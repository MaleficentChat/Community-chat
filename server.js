const express = require("express");
const helmet = require("helmet");
const session = require("express-session");
const connectPgSimple = require("connect-pg-simple");
const { Pool } = require("pg");
const { promisify } = require("node:util");
const { randomBytes, scrypt: scryptCallback, timingSafeEqual } = require("node:crypto");
const path = require("node:path");
const { rateLimit } = require("express-rate-limit");

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, options: "-c search_path=community_chat,public", ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false } });
const PgStore = connectPgSimple(session);
const scrypt = promisify(scryptCallback);
const isProduction = process.env.NODE_ENV === "production";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET must be set to a random string of at least 32 characters");
}

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

app.use(session({
  store: new PgStore({ pool, schemaName: "community_chat", tableName: "user_sessions", createTableIfMissing: true }),
  name: "communitychat.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: isProduction, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 7 }
}));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again later." }
});
const messageLimiter = rateLimit({
  windowMs: 10 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Please slow down before sending another message." }
});

async function initializeDatabase() {
  // Keep Community-chat isolated from the legacy app even though both use the same Render database.
  await pool.query("CREATE SCHEMA IF NOT EXISTS community_chat");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      username VARCHAR(24) NOT NULL,
      username_normalized VARCHAR(24) NOT NULL UNIQUE,
      email VARCHAR(254) NOT NULL,
      email_normalized VARCHAR(254) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content VARCHAR(1000) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS messages_created_at_idx ON messages (created_at DESC, id DESC)");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ");
}

function publicUser(user) {
  return { id: user.id, username: user.username, createdAt: user.created_at };
}
function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}
async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${Buffer.from(derived).toString("hex")}`;
}
async function verifyPassword(password, stored) {
  const parts = String(stored).split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const expected = Buffer.from(parts[2], "hex");
  const actual = Buffer.from(await scrypt(password, parts[1], expected.length));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
function regenerateSession(req) {
  return new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
}
async function requireUser(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: "Please log in to use the chat." });
  try {
    const result = await pool.query("SELECT id, username FROM users WHERE id = $1", [req.session.userId]);
    if (!result.rows[0]) return res.status(401).json({ error: "Please log in again." });
    req.currentUser = result.rows[0];
    next();
  } catch (error) {
    next(error);
  }
}

app.post("/api/auth/register", authLimiter, async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim();
    const password = String(req.body.password || "");
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) return res.status(400).json({ error: "Username must be 3–24 characters and use only letters, numbers, or underscores." });
    if (!validEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (password.length < 8 || password.length > 128) return res.status(400).json({ error: "Password must be between 8 and 128 characters." });

    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      "INSERT INTO users (username, username_normalized, email, email_normalized, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING id, username, created_at",
      [username, username.toLowerCase(), email, email.toLowerCase(), passwordHash]
    );
    await regenerateSession(req);
    req.session.userId = result.rows[0].id;
    await pool.query("UPDATE users SET last_seen_at = NOW() WHERE id = $1", [result.rows[0].id]);
    res.status(201).json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "That username or email is already registered." });
    next(error);
  }
});

app.post("/api/auth/login", authLimiter, async (req, res, next) => {
  try {
    const identity = String(req.body.identity || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!identity || !password) return res.status(400).json({ error: "Enter your username/email and password." });
    const result = await pool.query(
      "SELECT id, username, created_at, password_hash FROM users WHERE username_normalized = $1 OR email_normalized = $1 LIMIT 1",
      [identity]
    );
    const user = result.rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) return res.status(401).json({ error: "Incorrect login details." });
    await regenerateSession(req);
    req.session.userId = user.id;
    await pool.query("UPDATE users SET last_seen_at = NOW() WHERE id = $1", [user.id]);
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/me", async (req, res, next) => {
  try {
    if (!req.session.userId) return res.json({ user: null });
    const result = await pool.query("SELECT id, username, created_at FROM users WHERE id = $1", [req.session.userId]);
    if (!result.rows[0]) return req.session.destroy(() => res.json({ user: null }));
    await pool.query("UPDATE users SET last_seen_at = NOW() WHERE id = $1", [result.rows[0].id]);
    res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(error => {
    if (error) return res.status(500).json({ error: "Could not log out. Please try again." });
    res.clearCookie("communitychat.sid", { httpOnly: true, secure: isProduction, sameSite: "lax" });
    res.json({ success: true });
  });
});

app.get("/api/chat/messages", requireUser, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT m.id, m.content, m.created_at, u.username
       FROM messages m JOIN users u ON u.id = m.user_id
       ORDER BY m.id DESC LIMIT 60`
    );
    res.json({ messages: result.rows.reverse().map(row => ({
      id: row.id, content: row.content, username: row.username, createdAt: row.created_at
    })) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/chat/messages", requireUser, messageLimiter, async (req, res, next) => {
  try {
    const content = String(req.body.content || "").trim();
    if (!content) return res.status(400).json({ error: "Write a message first." });
    if (content.length > 1000) return res.status(400).json({ error: "Messages can be up to 1000 characters." });
    const result = await pool.query(
      "INSERT INTO messages (user_id, content) VALUES ($1, $2) RETURNING id, content, created_at",
      [req.currentUser.id, content]
    );
    const row = result.rows[0];
    res.status(201).json({ message: {
      id: row.id, content: row.content, username: req.currentUser.username, createdAt: row.created_at
    } });
  } catch (error) {
    next(error);
  }
});


app.post("/api/presence/heartbeat", requireUser, async (req, res, next) => {
  try {
    await pool.query("UPDATE users SET last_seen_at = NOW() WHERE id = $1", [req.currentUser.id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/people", requireUser, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, username, created_at, last_seen_at,
              (last_seen_at IS NOT NULL AND last_seen_at > NOW() - INTERVAL '75 seconds') AS online
       FROM users
       ORDER BY online DESC, username_normalized ASC
       LIMIT 500`
    );
    res.json({
      users: result.rows.map(user => ({
        id: user.id,
        username: user.username,
        createdAt: user.created_at,
        online: user.online,
        lastSeenAt: user.last_seen_at
      }))
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

const port = Number(process.env.PORT) || 3000;
initializeDatabase()
  .then(() => app.listen(port, "0.0.0.0", () => console.log(`Community Chat listening on ${port}`)))
  .catch(error => {
    console.error("Database initialization failed:", error);
    process.exit(1);
  });
process.on("SIGTERM", async () => {
  await pool.end();
  process.exit(0);
});