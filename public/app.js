const form = document.querySelector("#auth-form");
const message = document.querySelector("#message");
const submitButton = document.querySelector("#submit-button");
const authView = document.querySelector("#auth-view");
const signedInView = document.querySelector("#signed-in-view");
const tabs = [...document.querySelectorAll(".tab")];
let mode = "login";

function setMessage(text, success = false) {
  message.textContent = text;
  message.classList.toggle("success", success);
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

function showUser(user) {
  authView.hidden = Boolean(user);
  signedInView.hidden = !user;
  if (user) document.querySelector("#welcome-title").textContent = `Welcome, ${user.username}!`;
}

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
    showUser(data.user);
    form.reset();
  } catch (error) {
    setMessage(error.message);
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = mode === "register" ? "Create account" : "Log in";
  }
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  try {
    await request("/api/auth/logout", { method: "POST", body: "{}" });
    showUser(null);
    setMode("login");
  } catch (error) {
    showUser(null);
  }
});

request("/api/auth/me")
  .then(data => showUser(data.user))
  .catch(() => showUser(null));