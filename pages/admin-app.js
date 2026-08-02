const dashboardUser = document.querySelector("#dashboard-user");
const logoutButton = document.querySelector("#logout-button");
const clientForm = document.querySelector("#client-form");
const cancelEditButton = document.querySelector("#cancel-edit");
const formTitle = document.querySelector("#form-title");
const formSubtitle = document.querySelector("#form-subtitle");
const formMessage = document.querySelector("#form-message");
const submitButton = clientForm.querySelector('button[type="submit"]');
const clientsTableBody = document.querySelector("#clients-table-body");
const logsContainer = document.querySelector("#logs-container");
const totalClientsEl = document.querySelector("#total-clients");
const activeClientsEl = document.querySelector("#active-clients");
const renewalWindowEl = document.querySelector("#renewal-window");
const connectedNowEl = document.querySelector("#connected-now");

let editingClientId = null;
let cachedClients = [];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDate(value) {
  if (!value) {
    return "N/A";
  }

  return new Date(value).toLocaleString();
}

function showFormMessage(text, type) {
  formMessage.textContent = text;
  formMessage.className = `message message-visible message-${type}`;
}

function clearFormMessage() {
  formMessage.textContent = "";
  formMessage.className = "message";
}

function setSummary(summary) {
  totalClientsEl.textContent = summary.totalClients;
  activeClientsEl.textContent = summary.activeClients;
  renewalWindowEl.textContent = summary.renewalWindow;
  connectedNowEl.textContent = summary.connectedNow;
}

function getStatusClass(status) {
  return `status-pill status-${status}`;
}

function fillForm(client) {
  editingClientId = client.id;
  formTitle.textContent = "Edit client";
  formSubtitle.textContent = "Update credentials, subscription status, current IP, and database path.";
  cancelEditButton.hidden = false;
  submitButton.textContent = "Save client";

  clientForm.full_name.value = client.full_name || "";
  clientForm.username.value = client.username || "";
  clientForm.password_value.value = client.password_value || "";
  clientForm.plan_name.value = client.plan_name || "";
  clientForm.subscription_status.value = client.subscription_status || "active";
  clientForm.reseller_name.value = client.reseller_name || "";
  clientForm.date_created.value = client.date_created ? client.date_created.slice(0, 10) : "";
  clientForm.date_expiry.value = client.date_expiry ? client.date_expiry.slice(0, 10) : "";
  clientForm.current_ip.value = client.current_ip || "";
  clientForm.database_path.value = client.database_path || "";
  clientForm.is_connected.checked = Boolean(client.is_connected);
  clientForm.notes.value = client.notes || "";
  clearFormMessage();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetForm() {
  editingClientId = null;
  clientForm.reset();
  clientForm.subscription_status.value = "active";
  formTitle.textContent = "Add new client";
  formSubtitle.textContent = "Create a client account with login credentials, subscription dates, IP, and database path.";
  cancelEditButton.hidden = true;
  submitButton.textContent = "Create client";
  clearFormMessage();
}

function renderClients(clients) {
  cachedClients = clients;
  clientsTableBody.innerHTML = "";

  if (clients.length === 0) {
    clientsTableBody.innerHTML = `
      <tr>
        <td colspan="10" class="muted">No clients found.</td>
      </tr>
    `;
    return;
  }

  for (const client of clients) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>
        <strong>${escapeHtml(client.full_name)}</strong><br>
        <span class="muted">${escapeHtml(client.reseller_name)}</span>
      </td>
      <td>${escapeHtml(client.username)}</td>
      <td>${escapeHtml(client.password_value)}</td>
      <td>${escapeHtml(client.plan_name)}</td>
      <td><span class="${getStatusClass(client.subscription_status)}">${escapeHtml(client.subscription_status.replace("_", " "))}</span></td>
      <td>${escapeHtml(client.current_ip || "N/A")}</td>
      <td>${escapeHtml(client.database_path || "N/A")}</td>
      <td>${escapeHtml(client.date_expiry ? client.date_expiry.slice(0, 10) : "N/A")}</td>
      <td>${escapeHtml(client.last_connected_at ? formatDate(client.last_connected_at) : "Never")}</td>
      <td>
        <button class="btn btn-secondary" data-edit-client="${client.id}">Edit</button>
      </td>
    `;
    clientsTableBody.appendChild(row);
  }
}

function renderLogs(logs) {
  logsContainer.innerHTML = "";

  if (logs.length === 0) {
    logsContainer.innerHTML = `<div class="log-item"><p class="muted">No access logs yet.</p></div>`;
    return;
  }

  for (const log of logs) {
    const item = document.createElement("article");
    item.className = "log-item";
    item.innerHTML = `
      <div class="title-stack">
        <p><strong>${escapeHtml(log.full_name || log.username)}</strong></p>
        <p class="muted">Username: ${escapeHtml(log.username)}</p>
        <p class="muted">IP: ${escapeHtml(log.current_ip || "N/A")}</p>
        <p class="muted">Database path: ${escapeHtml(log.database_path)}</p>
        <p class="muted">Status: ${escapeHtml(log.login_status)}</p>
        <p class="muted">${escapeHtml(formatDate(log.created_at))}</p>
      </div>
    `;
    logsContainer.appendChild(item);
  }
}

async function ensureSession() {
  const response = await fetch("/api/session");

  if (!response.ok) {
    window.location.href = "/pages/simple-login.html";
    throw new Error("Unauthenticated");
  }

  const data = await response.json();
  dashboardUser.textContent = data.user.displayName || data.user.username;
}

async function loadDashboard() {
  const response = await fetch("/api/dashboard");
  if (!response.ok) {
    throw new Error("Unable to load dashboard.");
  }

  const data = await response.json();
  setSummary(data.summary);
  renderClients(data.clients);
  renderLogs(data.recentLogs);
}

async function saveClient(event) {
  event.preventDefault();
  clearFormMessage();

  const payload = {
    full_name: clientForm.full_name.value.trim(),
    username: clientForm.username.value.trim(),
    password_value: clientForm.password_value.value.trim(),
    plan_name: clientForm.plan_name.value.trim(),
    subscription_status: clientForm.subscription_status.value,
    reseller_name: clientForm.reseller_name.value.trim(),
    date_created: clientForm.date_created.value,
    date_expiry: clientForm.date_expiry.value,
    current_ip: clientForm.current_ip.value.trim(),
    database_path: clientForm.database_path.value.trim(),
    is_connected: clientForm.is_connected.checked,
    notes: clientForm.notes.value.trim(),
  };

  const endpoint = editingClientId ? `/api/clients/${editingClientId}` : "/api/clients";
  const method = editingClientId ? "PUT" : "POST";
  submitButton.disabled = true;
  submitButton.textContent = editingClientId ? "Saving..." : "Creating...";

  try {
    const response = await fetch(endpoint, {
      method,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "Unable to save client.");
    }

    const successMessage = editingClientId ? "Client updated successfully." : "Client created successfully.";
    resetForm();
    await loadDashboard();
    showFormMessage(successMessage, "success");
  } catch (error) {
    showFormMessage(error.message, "error");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = editingClientId ? "Save client" : "Create client";
  }
}

async function logout() {
  await fetch("/api/auth/logout", {
    method: "POST",
  });

  window.location.href = "/pages/simple-login.html";
}

clientsTableBody.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  const clientId = target.dataset.editClient;
  if (!clientId) {
    return;
  }

  const client = cachedClients.find((item) => String(item.id) === clientId);
  if (client) {
    fillForm(client);
  }
});

clientForm.addEventListener("submit", saveClient);
cancelEditButton.addEventListener("click", resetForm);
logoutButton.addEventListener("click", logout);

(async function init() {
  try {
    await ensureSession();
    await loadDashboard();
    resetForm();
  } catch (_error) {
    // Redirect is already handled in ensureSession.
  }
})();
