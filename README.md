# Subscription Control

MySQL-backed web app for managing client accounts and subscriptions.

## Features

- Admin login with username/password
- Client CRUD for username, password, expiry, reseller, current IP, and database path
- Standard client access endpoint that updates `current_ip` and `database_path`
- Recent access log view in the dashboard

## Setup

1. Start MySQL in one of these ways:

```bash
docker compose up -d mysql
```

Or use your own MySQL server with permission to create databases and tables.

2. Copy `.env.example` values into your environment.
3. If you use the included Docker MySQL, these values work:

```bash
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=root
DB_NAME=subscription_control
```

4. Install dependencies:

```bash
npm install
```

5. Start the app:

```bash
npm start
```

6. Open [http://localhost:3000/pages/simple-login.html](http://localhost:3000/pages/simple-login.html)

## Default Admin

- Username: `admin`
- Password: `admin12345`

Override these with `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_DISPLAY_NAME`.

## Client Access Endpoint

Use this endpoint from any client/service that needs to authenticate with stored client credentials and report its current network/database information:

```http
POST /api/client-access
Content-Type: application/json
```

```json
{
  "username": "nbennett",
  "password": "N0ra!2026",
  "current_ip": "102.64.18.21",
  "database_path": "/srv/atlas/client-nora.db"
}
```

On success the endpoint stores `current_ip` and `database_path` back into the matching client record and adds an audit log entry.
