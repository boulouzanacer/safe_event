const crypto = require("crypto");
const { existsSync } = require("fs");
const fs = require("fs/promises");
const path = require("path");

const cookieParser = require("cookie-parser");
const dotenv = require("dotenv");
const express = require("express");
const mysql = require("mysql2/promise");

const envFiles = [".env", ".env.example"];
for (const envFile of envFiles) {
  const envPath = path.join(__dirname, envFile);
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = "subscription_control_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

const dbConfig = {
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "subscription_control",
};

const defaultAdmin = {
  username: process.env.ADMIN_USERNAME || "admin",
  password: process.env.ADMIN_PASSWORD || "admin12345",
  displayName: process.env.ADMIN_DISPLAY_NAME || "Main Administrator",
};

const sessionStore = new Map();
let pool;

app.use(express.json());
app.use(cookieParser());
app.use(express.static(__dirname));

function randomToken() {
  return crypto.randomBytes(32).toString("hex");
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedValue) {
  if (!storedValue || !storedValue.includes(":")) {
    return false;
  }

  const [salt, originalHash] = storedValue.split(":");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(originalHash, "hex"));
}

function cleanExpiredSessions() {
  const now = Date.now();

  for (const [token, session] of sessionStore.entries()) {
    if (session.expiresAt <= now) {
      sessionStore.delete(token);
    }
  }
}

async function ensureDatabase() {
  const bootstrapPool = await mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    multipleStatements: true,
  });

  await bootstrapPool.query(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\``);
  await bootstrapPool.end();

  pool = await mysql.createPool({
    ...dbConfig,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    multipleStatements: true,
  });

  const schema = await fs.readFile(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(schema);
}

async function seedAdmin() {
  const [admins] = await pool.query("SELECT id FROM admins WHERE username = ? LIMIT 1", [defaultAdmin.username]);

  if (admins.length > 0) {
    return;
  }

  await pool.query(
    "INSERT INTO admins (username, password_hash, display_name) VALUES (?, ?, ?)",
    [defaultAdmin.username, hashPassword(defaultAdmin.password), defaultAdmin.displayName]
  );
}

async function seedClients() {
  const [rows] = await pool.query("SELECT COUNT(*) AS total FROM clients");

  if (rows[0].total > 0) {
    return;
  }

  const sampleClients = [
    [
      "Nora Bennett",
      "nbennett",
      "N0ra!2026",
      "Premium 12M",
      "active",
      "Atlas Distribution",
      "2026-01-12",
      "2027-01-12",
      "102.64.18.21",
      "/srv/atlas/client-nora.db",
      new Date(),
      1,
      "Priority account with stable access usage.",
    ],
    [
      "Idris Kamel",
      "ikamel",
      "Idr!s#88",
      "Business 6M",
      "active",
      "Lattice Services",
      "2026-03-03",
      "2026-09-03",
      "41.201.77.9",
      "/srv/lattice/ikamel.sqlite",
      new Date(),
      1,
      "Healthy customer with regular connections.",
    ],
    [
      "Maya Chen",
      "mchen",
      "M@yaPass44",
      "Standard 6M",
      "renew_soon",
      "Nova Resell Group",
      "2026-02-19",
      "2026-08-19",
      "196.41.22.208",
      "/srv/nova/maya/main.db",
      new Date(Date.now() - 1000 * 60 * 60 * 11),
      0,
      "Near expiry and needs renewal follow-up.",
    ],
  ];

  await pool.query(
    `INSERT INTO clients
      (full_name, username, password_value, plan_name, subscription_status, reseller_name, date_created, date_expiry, current_ip, database_path, last_connected_at, is_connected, notes)
     VALUES ?`,
    [sampleClients]
  );
}

function getRequestIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }

  return req.ip || req.socket?.remoteAddress || null;
}

async function buildDashboardPayload() {
  const [clients] = await pool.query(
    `SELECT
      id,
      full_name,
      username,
      password_value,
      plan_name,
      subscription_status,
      reseller_name,
      date_created,
      date_expiry,
      current_ip,
      database_path,
      last_connected_at,
      is_connected,
      notes,
      updated_at
    FROM clients
    ORDER BY updated_at DESC, full_name ASC`
  );

  const [recentLogs] = await pool.query(
    `SELECT
      access_logs.id,
      access_logs.username,
      access_logs.current_ip,
      access_logs.database_path,
      access_logs.login_status,
      access_logs.created_at,
      clients.full_name
    FROM access_logs
    LEFT JOIN clients ON clients.id = access_logs.client_id
    ORDER BY access_logs.created_at DESC
    LIMIT 8`
  );

  const now = new Date();
  const next14Days = new Date();
  next14Days.setDate(next14Days.getDate() + 14);

  const summary = {
    totalClients: clients.length,
    activeClients: clients.filter((client) => client.subscription_status === "active").length,
    connectedNow: clients.filter((client) => Boolean(client.is_connected)).length,
    renewalWindow: clients.filter((client) => {
      if (!client.date_expiry) {
        return false;
      }

      const expiry = new Date(client.date_expiry);
      return expiry >= now && expiry <= next14Days;
    }).length,
  };

  return { summary, clients, recentLogs };
}

async function authMiddleware(req, res, next) {
  cleanExpiredSessions();
  const token = req.cookies[SESSION_COOKIE];

  if (!token || !sessionStore.has(token)) {
    return res.status(401).json({ message: "Authentication required." });
  }

  const session = sessionStore.get(token);
  req.session = session;
  return next();
}

app.get("/", (_req, res) => {
  res.redirect("/pages/simple-login.html");
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/auth/login", async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");

  if (!username || !password) {
    return res.status(400).json({ message: "Username and password are required." });
  }

  const [admins] = await pool.query(
    "SELECT id, username, password_hash, display_name FROM admins WHERE username = ? LIMIT 1",
    [username]
  );

  const admin = admins[0];
  if (!admin || !verifyPassword(password, admin.password_hash)) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const token = randomToken();
  sessionStore.set(token, {
    token,
    adminId: admin.id,
    username: admin.username,
    displayName: admin.display_name,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: SESSION_TTL_MS,
  });

  return res.json({
    user: {
      id: admin.id,
      username: admin.username,
      displayName: admin.display_name,
    },
  });
});

app.get("/api/session", authMiddleware, async (req, res) => {
  res.json({
    user: {
      id: req.session.adminId,
      username: req.session.username,
      displayName: req.session.displayName,
    },
  });
});

app.post("/api/auth/logout", authMiddleware, async (req, res) => {
  sessionStore.delete(req.cookies[SESSION_COOKIE]);
  res.clearCookie(SESSION_COOKIE);
  res.json({ success: true });
});

app.get("/api/dashboard", authMiddleware, async (_req, res) => {
  res.json(await buildDashboardPayload());
});

app.get("/api/clients", authMiddleware, async (_req, res) => {
  const [clients] = await pool.query(
    `SELECT
      id,
      full_name,
      username,
      password_value,
      plan_name,
      subscription_status,
      reseller_name,
      date_created,
      date_expiry,
      current_ip,
      database_path,
      last_connected_at,
      is_connected,
      notes,
      updated_at
    FROM clients
    ORDER BY updated_at DESC, full_name ASC`
  );

  res.json({ clients });
});

app.post("/api/clients", authMiddleware, async (req, res) => {
  const payload = {
    fullName: String(req.body?.full_name || "").trim(),
    username: String(req.body?.username || "").trim(),
    passwordValue: String(req.body?.password_value || "").trim(),
    planName: String(req.body?.plan_name || "Standard 6M").trim(),
    subscriptionStatus: String(req.body?.subscription_status || "active").trim(),
    resellerName: String(req.body?.reseller_name || "Direct").trim(),
    dateCreated: String(req.body?.date_created || "").trim(),
    dateExpiry: String(req.body?.date_expiry || "").trim(),
    currentIp: String(req.body?.current_ip || "").trim() || null,
    databasePath: String(req.body?.database_path || "").trim() || null,
    notes: String(req.body?.notes || "").trim() || null,
    isConnected: req.body?.is_connected ? 1 : 0,
  };

  if (!payload.fullName || !payload.username || !payload.passwordValue || !payload.dateCreated || !payload.dateExpiry) {
    return res.status(400).json({ message: "Missing required client fields." });
  }

  const [existing] = await pool.query("SELECT id FROM clients WHERE username = ? LIMIT 1", [payload.username]);
  if (existing.length > 0) {
    return res.status(409).json({ message: "A client with this username already exists." });
  }

  const [result] = await pool.query(
    `INSERT INTO clients
      (full_name, username, password_value, plan_name, subscription_status, reseller_name, date_created, date_expiry, current_ip, database_path, notes, is_connected, last_connected_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.fullName,
      payload.username,
      payload.passwordValue,
      payload.planName,
      payload.subscriptionStatus,
      payload.resellerName,
      payload.dateCreated,
      payload.dateExpiry,
      payload.currentIp,
      payload.databasePath,
      payload.notes,
      payload.isConnected,
      payload.isConnected ? new Date() : null,
    ]
  );

  res.status(201).json({ id: result.insertId });
});

app.put("/api/clients/:id", authMiddleware, async (req, res) => {
  const clientId = Number(req.params.id);
  if (!Number.isInteger(clientId)) {
    return res.status(400).json({ message: "Invalid client id." });
  }

  const payload = {
    fullName: String(req.body?.full_name || "").trim(),
    username: String(req.body?.username || "").trim(),
    passwordValue: String(req.body?.password_value || "").trim(),
    planName: String(req.body?.plan_name || "Standard 6M").trim(),
    subscriptionStatus: String(req.body?.subscription_status || "active").trim(),
    resellerName: String(req.body?.reseller_name || "Direct").trim(),
    dateCreated: String(req.body?.date_created || "").trim(),
    dateExpiry: String(req.body?.date_expiry || "").trim(),
    currentIp: String(req.body?.current_ip || "").trim() || null,
    databasePath: String(req.body?.database_path || "").trim() || null,
    notes: String(req.body?.notes || "").trim() || null,
    isConnected: req.body?.is_connected ? 1 : 0,
  };

  if (!payload.fullName || !payload.username || !payload.passwordValue || !payload.dateCreated || !payload.dateExpiry) {
    return res.status(400).json({ message: "Missing required client fields." });
  }

  const [duplicate] = await pool.query(
    "SELECT id FROM clients WHERE username = ? AND id <> ? LIMIT 1",
    [payload.username, clientId]
  );
  if (duplicate.length > 0) {
    return res.status(409).json({ message: "Another client already uses this username." });
  }

  const [result] = await pool.query(
    `UPDATE clients
     SET full_name = ?, username = ?, password_value = ?, plan_name = ?, subscription_status = ?, reseller_name = ?, date_created = ?, date_expiry = ?, current_ip = ?, database_path = ?, notes = ?, is_connected = ?, last_connected_at = ?
     WHERE id = ?`,
    [
      payload.fullName,
      payload.username,
      payload.passwordValue,
      payload.planName,
      payload.subscriptionStatus,
      payload.resellerName,
      payload.dateCreated,
      payload.dateExpiry,
      payload.currentIp,
      payload.databasePath,
      payload.notes,
      payload.isConnected,
      payload.isConnected ? new Date() : null,
      clientId,
    ]
  );

  if (result.affectedRows === 0) {
    return res.status(404).json({ message: "Client not found." });
  }

  return res.json({ success: true });
});

app.post("/api/client-access", async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const currentIp = String(req.body?.current_ip || "").trim() || getRequestIp(req);
  const databasePath = String(req.body?.database_path || "").trim();

  if (!username || !password || !databasePath) {
    return res.status(400).json({
      message: "username, password, and database_path are required.",
    });
  }

  const [clients] = await pool.query(
    "SELECT id, full_name, username FROM clients WHERE username = ? AND password_value = ? LIMIT 1",
    [username, password]
  );

  const client = clients[0];

  if (!client) {
    await pool.query(
      `INSERT INTO access_logs (client_id, username, current_ip, database_path, login_status)
       VALUES (?, ?, ?, ?, ?)`,
      [null, username, currentIp, databasePath, "failed"]
    );

    return res.status(401).json({ message: "Invalid client credentials." });
  }

  await pool.query(
    `UPDATE clients
     SET current_ip = ?, database_path = ?, last_connected_at = ?, is_connected = 1
     WHERE id = ?`,
    [currentIp, databasePath, new Date(), client.id]
  );

  await pool.query(
    `INSERT INTO access_logs (client_id, username, current_ip, database_path, login_status)
     VALUES (?, ?, ?, ?, ?)`,
    [client.id, username, currentIp, databasePath, "success"]
  );

  return res.json({
    success: true,
    client: {
      id: client.id,
      full_name: client.full_name,
      username: client.username,
      current_ip: currentIp,
      database_path: databasePath,
    },
  });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: "Internal server error." });
});

async function start() {
  await ensureDatabase();
  await seedAdmin();
  await seedClients();

  app.listen(PORT, () => {
    console.log(`Subscription Control running on http://localhost:${PORT}`);
  });
}

start().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
