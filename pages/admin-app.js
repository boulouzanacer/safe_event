const sectionMeta = {
  dashboard: {
    eyebrow: "Overview",
    title: "Dashboard",
    description: "Monitor client access, renewals, and account activity.",
  },
  resellers: {
    eyebrow: "Commercial view",
    title: "Resellers",
    description: "Review each reseller with client volume, status mix, and recent activity.",
  },
  clients: {
    eyebrow: "Account directory",
    title: "Clients",
    description: "Browse all clients and open the popup to add or edit any account.",
  },
  abonements: {
    eyebrow: "Subscription tracking",
    title: "Abonements",
    description: "Inspect expiring plans, blocked accounts, and plan distribution.",
  },
  users: {
    eyebrow: "Access control",
    title: "Users",
    description: "See the current administrator session and basic panel access details.",
  },
  settings: {
    eyebrow: "Configuration",
    title: "Settings",
    description: "Reference endpoint usage and local operating details.",
  },
};

const dashboardUser = document.querySelector("#dashboard-user");
const logoutButton = document.querySelector("#logout-button");
const openAddClientButton = document.querySelector("#open-add-client");
const navButtons = Array.from(document.querySelectorAll("[data-section-target]"));
const sectionPanels = Array.from(document.querySelectorAll("[data-section]"));
const sectionEyebrow = document.querySelector("#section-eyebrow");
const sectionTitle = document.querySelector("#section-title");
const sectionDescription = document.querySelector("#section-description");
const pageMessage = document.querySelector("#page-message");

const clientModal = document.querySelector("#client-modal");
const closeClientModalButton = document.querySelector("#close-client-modal");
const clientForm = document.querySelector("#client-form");
const cancelEditButton = document.querySelector("#cancel-edit");
const formTitle = document.querySelector("#form-title");
const formSubtitle = document.querySelector("#form-subtitle");
const formMessage = document.querySelector("#form-message");
const submitButton = clientForm.querySelector('button[type="submit"]');

const clientsTableBody = document.querySelector("#clients-table-body");
const logsContainer = document.querySelector("#logs-container");
const resellersContainer = document.querySelector("#resellers-container");
const subscriptionsContainer = document.querySelector("#subscriptions-container");
const usersContainer = document.querySelector("#users-container");
const dashboardHighlights = document.querySelector("#dashboard-highlights");
const totalClientsEl = document.querySelector("#total-clients");
const activeClientsEl = document.querySelector("#active-clients");
const renewalWindowEl = document.querySelector("#renewal-window");
const connectedNowEl = document.querySelector("#connected-now");

let editingClientId = null;
let cachedClients = [];
let currentSection = "dashboard";
let currentUser = null;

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

function formatDateOnly(value) {
  if (!value) {
    return "N/A";
  }

  return new Date(value).toLocaleDateString();
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function showFormMessage(text, type) {
  formMessage.textContent = text;
  formMessage.className = `message message-visible message-${type}`;
}

function clearFormMessage() {
  formMessage.textContent = "";
  formMessage.className = "message";
}

function showPageMessage(text, type) {
  pageMessage.textContent = text;
  pageMessage.className = `page-message message-visible message-${type}`;
}

function clearPageMessage() {
  pageMessage.textContent = "";
  pageMessage.className = "page-message";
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

function openClientModal() {
  clientModal.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeClientModal() {
  clientModal.hidden = true;
  document.body.style.overflow = "";
  clearFormMessage();
}

function fillForm(client) {
  editingClientId = client.id;
  formTitle.textContent = "Edit client";
  formSubtitle.textContent = "Update credentials, subscription status, reseller, current IP, and database path.";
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
  openClientModal();
}

function resetForm() {
  editingClientId = null;
  clientForm.reset();
  clientForm.subscription_status.value = "active";
  formTitle.textContent = "Add client";
  formSubtitle.textContent = "Create a client account with login credentials, subscription dates, IP, and database path.";
  cancelEditButton.hidden = true;
  submitButton.textContent = "Create client";
  clearFormMessage();
}

function activateSection(sectionName) {
  currentSection = sectionName;

  for (const button of navButtons) {
    button.classList.toggle("nav-item-active", button.dataset.sectionTarget === sectionName);
  }

  for (const panel of sectionPanels) {
    const isActive = panel.dataset.section === sectionName;
    panel.hidden = !isActive;
    panel.classList.toggle("section-active", isActive);
  }

  const meta = sectionMeta[sectionName];
  sectionEyebrow.textContent = meta.eyebrow;
  sectionTitle.textContent = meta.title;
  sectionDescription.textContent = meta.description;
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
        <div class="table-primary">${escapeHtml(client.full_name)}</div>
        <div class="table-secondary">${escapeHtml(client.notes || "No notes")}</div>
      </td>
      <td>${escapeHtml(client.reseller_name || "Direct")}</td>
      <td>${escapeHtml(client.username)}</td>
      <td>
        <div class="table-primary">${escapeHtml(client.plan_name)}</div>
        <div class="table-secondary">Created ${escapeHtml(client.date_created ? client.date_created.slice(0, 10) : "N/A")}</div>
      </td>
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

function groupResellers(clients) {
  const resellers = new Map();

  for (const client of clients) {
    const resellerName = client.reseller_name || "Direct";
    if (!resellers.has(resellerName)) {
      resellers.set(resellerName, {
        name: resellerName,
        total: 0,
        connected: 0,
        renewSoon: 0,
        latestExpiry: null,
      });
    }

    const reseller = resellers.get(resellerName);
    reseller.total += 1;
    reseller.connected += client.is_connected ? 1 : 0;
    reseller.renewSoon += client.subscription_status === "renew_soon" ? 1 : 0;

    if (client.date_expiry) {
      const expiryTime = new Date(client.date_expiry).getTime();
      if (!reseller.latestExpiry || expiryTime < reseller.latestExpiry) {
        reseller.latestExpiry = expiryTime;
      }
    }
  }

  return Array.from(resellers.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

function renderResellers(clients) {
  const resellers = groupResellers(clients);
  resellersContainer.innerHTML = "";

  if (resellers.length === 0) {
    resellersContainer.innerHTML = `<article class="detail-card"><p class="muted">No resellers yet.</p></article>`;
    return;
  }

  for (const reseller of resellers) {
    const card = document.createElement("article");
    card.className = "detail-card";
    card.innerHTML = `
      <p class="detail-label">Reseller</p>
      <p class="detail-title">${escapeHtml(reseller.name)}</p>
      <ul class="detail-meta">
        <li><strong>${pluralize(reseller.total, "client")}</strong></li>
        <li>${pluralize(reseller.connected, "connected account")}</li>
        <li>${pluralize(reseller.renewSoon, "renewal soon")}</li>
        <li>Nearest expiry: ${escapeHtml(reseller.latestExpiry ? formatDateOnly(reseller.latestExpiry) : "N/A")}</li>
      </ul>
    `;
    resellersContainer.appendChild(card);
  }
}

function renderSubscriptions(clients) {
  const active = clients.filter((client) => client.subscription_status === "active").length;
  const renewSoon = clients.filter((client) => client.subscription_status === "renew_soon").length;
  const expired = clients.filter((client) => client.subscription_status === "expired").length;
  const blocked = clients.filter((client) => client.subscription_status === "blocked").length;

  const expiringClients = [...clients]
    .filter((client) => client.date_expiry)
    .sort((a, b) => new Date(a.date_expiry) - new Date(b.date_expiry))
    .slice(0, 4);

  subscriptionsContainer.innerHTML = `
    <article class="detail-card">
      <p class="detail-label">Status mix</p>
      <p class="detail-title">${active} active / ${renewSoon} renewal soon</p>
      <ul class="detail-meta">
        <li>Expired: <strong>${expired}</strong></li>
        <li>Blocked: <strong>${blocked}</strong></li>
      </ul>
    </article>
    <article class="detail-card">
      <p class="detail-label">Next expiries</p>
      <p class="detail-title">${expiringClients.length ? "Closest subscription dates" : "No expiry data"}</p>
      <ul class="detail-list">
        ${expiringClients.length
          ? expiringClients
              .map(
                (client) => `<li>${escapeHtml(client.full_name)} - ${escapeHtml(client.plan_name)} - ${escapeHtml(formatDateOnly(client.date_expiry))}</li>`
              )
              .join("")
          : "<li>No clients available.</li>"}
      </ul>
    </article>
  `;
}

function renderDashboardHighlights(clients, recentLogs) {
  const topReseller = groupResellers(clients)[0];
  const lastLog = recentLogs[0];
  const blockedClients = clients.filter((client) => client.subscription_status === "blocked").length;

  dashboardHighlights.innerHTML = `
    <article class="detail-card">
      <p class="detail-label">Top reseller</p>
      <p class="detail-title">${escapeHtml(topReseller?.name || "N/A")}</p>
      <p class="muted">${topReseller ? pluralize(topReseller.total, "client") : "No reseller activity yet."}</p>
    </article>
    <article class="detail-card">
      <p class="detail-label">Blocked accounts</p>
      <p class="detail-title">${blockedClients}</p>
      <p class="muted">Clients currently marked as blocked.</p>
    </article>
    <article class="detail-card">
      <p class="detail-label">Latest activity</p>
      <p class="detail-title">${escapeHtml(lastLog?.full_name || lastLog?.username || "No log yet")}</p>
      <p class="muted">${escapeHtml(lastLog ? formatDate(lastLog.created_at) : "Awaiting first client-access call.")}</p>
    </article>
  `;
}

function renderUsers() {
  usersContainer.innerHTML = `
    <article class="detail-card">
      <p class="detail-label">Current administrator</p>
      <p class="detail-title">${escapeHtml(currentUser?.displayName || currentUser?.username || "Unknown user")}</p>
      <ul class="detail-meta">
        <li>Username: <strong>${escapeHtml(currentUser?.username || "N/A")}</strong></li>
        <li>Role: <strong>Main administrator</strong></li>
        <li>Access: Dashboard, client CRUD, logs, and settings view</li>
      </ul>
    </article>
    <article class="detail-card">
      <p class="detail-label">Session detail</p>
      <p class="detail-title">Browser-authenticated session</p>
      <p class="muted">This admin panel keeps the current session in an HTTP-only cookie after login.</p>
    </article>
  `;
}

async function ensureSession() {
  const response = await fetch("/api/session");

  if (!response.ok) {
    window.location.href = "/pages/simple-login.html";
    throw new Error("Unauthenticated");
  }

  const data = await response.json();
  currentUser = data.user;
  dashboardUser.textContent = data.user.displayName || data.user.username;
  renderUsers();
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
  renderResellers(data.clients);
  renderSubscriptions(data.clients);
  renderDashboardHighlights(data.clients, data.recentLogs);
}

async function saveClient(event) {
  event.preventDefault();
  clearFormMessage();
  clearPageMessage();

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
    closeClientModal();
    activateSection("clients");
    await loadDashboard();
    showPageMessage(successMessage, "success");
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

function handleClientsTableClick(event) {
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
}

function handleModalDismiss(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  if (target.dataset.closeModal === "true") {
    closeClientModal();
  }
}

function openAddClientModal() {
  resetForm();
  openClientModal();
}

for (const button of navButtons) {
  button.addEventListener("click", () => {
    clearPageMessage();
    activateSection(button.dataset.sectionTarget);
  });
}

clientsTableBody.addEventListener("click", handleClientsTableClick);
clientForm.addEventListener("submit", saveClient);
cancelEditButton.addEventListener("click", resetForm);
logoutButton.addEventListener("click", logout);
openAddClientButton.addEventListener("click", openAddClientModal);
closeClientModalButton.addEventListener("click", closeClientModal);
clientModal.addEventListener("click", handleModalDismiss);

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !clientModal.hidden) {
    closeClientModal();
  }
});

(async function init() {
  try {
    activateSection(currentSection);
    await ensureSession();
    await loadDashboard();
    resetForm();
  } catch (_error) {
    // Redirect is already handled in ensureSession.
  }
})();
