const form = document.querySelector("#auth-form");
const message = document.querySelector("#message");
const submitButton = document.querySelector("#submit-button");
const authView = document.querySelector("#auth-view");
const authCard = document.querySelector("#auth-card");
const intro = document.querySelector("#intro");
const chatApp = document.querySelector("#chat-app");
const tabs = [...document.querySelectorAll(".tab")];
const messagesElement = document.querySelector("#messages");
const messageForm = document.querySelector("#message-form");
const messageInput = document.querySelector("#message-input");
const sendButton = document.querySelector("#send-button");
const chatError = document.querySelector("#chat-error");
let mode = "login";
let currentUser = null;
let refreshTimer = null;
let loadingMessages = false;
let newestMessageId = "0";
let peopleTimer = null;
let peopleTab = "online";
let peopleUsers = [];
let peopleLoading = false;

function setMessage(text) {
  message.textContent = text;
}
function setMode(nextMode) {
  mode = nextMode;
  const registering = mode === "register";
  document.querySelector("#username-field").hidden = !registering;
  document.querySelector("#email-field").hidden = !registering;
  document.querySelector("#identity-field").hidden = registering;
  document.querySelector("#username").required = registering;
  document.querySelector("#email").required = registering;
  document.querySelector("#identity").required = !registering;
  document.querySelector("#password").autocomplete = registering ? "new-password" : "current-password";
  document.querySelector("#auth-title").textContent = registering ? "Create your account" : "Welcome back";
  document.querySelector("#auth-subtitle").textContent = registering ? "A few details and you're ready to go." : "Enter your details to continue.";
  submitButton.textContent = registering ? "Create account" : "Log in";
  tabs.forEach(tab => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  setMessage("");
}
tabs.forEach(tab => tab.addEventListener("click", () => setMode(tab.dataset.mode)));

async function request(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed. Please try again.");
  return data;
}

function showUser(user) {
  currentUser = user;
  const signedIn = Boolean(user);
  authCard.hidden = signedIn;
  intro.hidden = signedIn;
  chatApp.hidden = !signedIn;
  if (signedIn) {
    document.querySelector("#signed-in-as").textContent = user.username;
    startChat();
    sendPresenceHeartbeat();
    startPeoplePresence();
  } else {
    stopChat();
    stopPeoplePresence();
    closePeoplePanel();
  }
}

function formatTime(value) {
  const date = new Date(value);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderMessages(items) {
  const wasNearBottom = messagesElement.scrollHeight - messagesElement.scrollTop - messagesElement.clientHeight < 100;
  const fragment = document.createDocumentFragment();
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty-chat";
    empty.textContent = "No messages yet. Start the conversation!";
    fragment.append(empty);
  } else {
    for (const item of items) {
      const article = document.createElement("article");
      article.className = "chat-message";
      article.dataset.messageId = item.id;
      const avatar = document.createElement("div");
      avatar.className = "message-avatar";
      avatar.textContent = (item.username || "?").slice(0, 1).toUpperCase();
      const body = document.createElement("div");
      body.className = "message-body";
      const meta = document.createElement("div");
      meta.className = "message-meta";
      const username = document.createElement("strong");
      username.textContent = item.username;
      const time = document.createElement("time");
      time.dateTime = item.createdAt;
      time.textContent = formatTime(item.createdAt);
      const content = document.createElement("p");
      content.textContent = item.content;
      meta.append(username, time);
      body.append(meta, content);
      article.append(avatar, body);
      fragment.append(article);
    }
  }
  messagesElement.replaceChildren(fragment);
  if (wasNearBottom) messagesElement.scrollTop = messagesElement.scrollHeight;
  if (items.length) newestMessageId = String(items[items.length - 1].id);
}

async function loadMessages() {
  if (loadingMessages || !currentUser) return;
  loadingMessages = true;
  try {
    const data = await request("/api/chat/messages");
    renderMessages(data.messages || []);
    chatError.textContent = "";
  } catch (error) {
    chatError.textContent = error.message;
    if (error.message.toLowerCase().includes("log in")) showUser(null);
  } finally {
    loadingMessages = false;
  }
}

function startChat() {
  if (refreshTimer) clearInterval(refreshTimer);
  loadMessages();
  refreshTimer = setInterval(loadMessages, 4000);
}
function stopChat() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
  loadingMessages = false;
  messagesElement.replaceChildren();
  newestMessageId = "0";
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  setMessage("");
  submitButton.disabled = true;
  submitButton.textContent = mode === "register" ? "Creating account…" : "Signing in…";
  const values = new FormData(form);
  const payload = mode === "register"
    ? { username: values.get("username"), email: values.get("email"), password: values.get("password") }
    : { identity: values.get("identity"), password: values.get("password") };
  try {
    const data = await request(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(payload) });
    form.reset();
    showUser(data.user);
  } catch (error) {
    setMessage(error.message);
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = mode === "register" ? "Create account" : "Log in";
  }
});

messageForm.addEventListener("submit", async event => {
  event.preventDefault();
  const content = messageInput.value.trim();
  if (!content) return;
  sendButton.disabled = true;
  chatError.textContent = "";
  try {
    await request("/api/chat/messages", { method: "POST", body: JSON.stringify({ content }) });
    messageInput.value = "";
    messageInput.style.height = "auto";
    await loadMessages();
    messagesElement.scrollTop = messagesElement.scrollHeight;
  } catch (error) {
    chatError.textContent = error.message;
  } finally {
    sendButton.disabled = false;
    messageInput.focus();
  }
});

messageInput.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    messageForm.requestSubmit();
  }
});
messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = Math.min(messageInput.scrollHeight, 140) + "px";
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  try {
    await request("/api/auth/logout", { method: "POST", body: "{}" });
  } finally {
    showUser(null);
    form.reset();
    setMode("login");
  }
});


async function sendPresenceHeartbeat() {
  if (!currentUser) return;
  try { await request("/api/presence/heartbeat", { method: "POST", body: "{}" }); } catch {}
}
function startPeoplePresence() {
  stopPeoplePresence();
  peopleTimer = setInterval(() => {
    sendPresenceHeartbeat();
    if (!document.querySelector("#people-panel").classList.contains("open")) return;
    loadPeople();
  }, 30000);
}
function stopPeoplePresence() {
  if (peopleTimer) clearInterval(peopleTimer);
  peopleTimer = null;
}
function openPeoplePanel() {
  const panel = document.querySelector("#people-panel");
  panel.classList.add("open");
  panel.setAttribute("aria-hidden", "false");
  document.querySelector("#people-backdrop").hidden = false;
  document.querySelector("#people-toggle").setAttribute("aria-expanded", "true");
  loadPeople();
}
function closePeoplePanel() {
  const panel = document.querySelector("#people-panel");
  if (!panel) return;
  panel.classList.remove("open");
  panel.setAttribute("aria-hidden", "true");
  document.querySelector("#people-backdrop").hidden = true;
  document.querySelector("#people-toggle").setAttribute("aria-expanded", "false");
}
function renderPeople() {
  const query = document.querySelector("#people-search").value.trim().toLowerCase();
  const online = peopleUsers.filter(user => user.online);
  const offline = peopleUsers.filter(user => !user.online);
  document.querySelector("#people-count").textContent = online.length;
  document.querySelector("#people-online-count").textContent = online.length;
  document.querySelector("#people-total-count").textContent = peopleUsers.length;
  let users = peopleTab === "online" ? online : peopleTab === "offline" ? offline : peopleUsers;
  if (query) users = users.filter(user => user.username.toLowerCase().includes(query));
  const list = document.querySelector("#people-list");
  if (!users.length) {
    const empty = document.createElement("p");
    empty.className = "people-empty";
    empty.textContent = query ? "No members match your search." : peopleTab === "online" ? "Nobody is online right now." : "No members to show.";
    list.replaceChildren(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const user of users) {
    const row = document.createElement("div");
    row.className = "people-member";
    const avatar = document.createElement("span");
    avatar.className = "people-avatar";
    avatar.textContent = user.username.slice(0, 1).toUpperCase();
    const identity = document.createElement("span");
    identity.className = "people-identity";
    const name = document.createElement("strong");
    name.textContent = user.username;
    const status = document.createElement("small");
    status.textContent = user.online ? "Online" : "Offline";
    identity.append(name, status);
    const dot = document.createElement("i");
    dot.className = "people-status-dot" + (user.online ? " is-online" : "");
    dot.setAttribute("aria-label", user.online ? "Online" : "Offline");
    row.append(avatar, identity, dot);
    fragment.append(row);
  }
  list.replaceChildren(fragment);
}
async function loadPeople() {
  if (!currentUser || peopleLoading) return;
  peopleLoading = true;
  try {
    const data = await request("/api/people");
    peopleUsers = data.users || [];
    renderPeople();
  } catch (error) {
    const empty = document.createElement("p");
    empty.className = "people-empty";
    empty.textContent = error.message;
    document.querySelector("#people-list").replaceChildren(empty);
  } finally {
    peopleLoading = false;
  }
}
document.querySelector("#people-toggle").addEventListener("click", () => {
  document.querySelector("#people-panel").classList.contains("open") ? closePeoplePanel() : openPeoplePanel();
});
document.querySelector("#people-close").addEventListener("click", closePeoplePanel);
document.querySelector("#people-backdrop").addEventListener("click", closePeoplePanel);
document.querySelectorAll(".people-tab").forEach(button => button.addEventListener("click", () => {
  peopleTab = button.dataset.peopleTab;
  document.querySelectorAll(".people-tab").forEach(tab => {
    const active = tab === button;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  renderPeople();
}));
document.querySelector("#people-search").addEventListener("input", renderPeople);
document.addEventListener("keydown", event => { if (event.key === "Escape") closePeoplePanel(); });
window.addEventListener("focus", sendPresenceHeartbeat);

request("/api/auth/me")
  .then(data => showUser(data.user))
  .catch(() => showUser(null));