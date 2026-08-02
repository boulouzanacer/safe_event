const loginForm = document.querySelector("#login-form");
const loginMessage = document.querySelector("#login-message");

function showMessage(text, type) {
  loginMessage.textContent = text;
  loginMessage.className = `message message-visible message-${type}`;
}

async function checkSession() {
  try {
    const response = await fetch("/api/session");
    if (response.ok) {
      window.location.href = "/pages/admin-dashboard.html";
    }
  } catch (_error) {
    // No-op: unauthenticated state is expected on first load.
  }
}

async function login(event) {
  event.preventDefault();

  const formData = new FormData(loginForm);
  const payload = {
    username: formData.get("username"),
    password: formData.get("password"),
  };

  const submitButton = loginForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = "Signing in...";

  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Sign in failed.");
    }

    window.location.href = "/pages/admin-dashboard.html";
  } catch (error) {
    showMessage(error.message, "error");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Sign in";
  }
}

checkSession();
loginForm.addEventListener("submit", login);
