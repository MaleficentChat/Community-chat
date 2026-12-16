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
  } else {
    stopChat();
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

request("/api/auth/me")
  .then(data => showUser(data.user))
  .catch(() => showUser(null));