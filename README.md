# Recovo — Debt Recovery Management Platform

A full-stack application for managing debt recovery workflows: clients, accounts,
créances (debt records), relance (follow-up) scheduling, payments, interactions,
and audit logging.

- **Backend:** Node.js + Express + TypeScript + TypeORM + Oracle DB
- **Frontend:** Next.js 16 + React 19 + TanStack Query + TailwindCSS + shadcn/ui
- **Storage:** SeaweedFS (file uploads)
- **Auth:** Active Directory / LDAP (with a local mock mode for development)
- **API Docs:** Swagger UI served at `/api/docs`

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Quick Start (Local Dev)](#quick-start-local-dev)
3. [Environment Variables](#environment-variables)
4. [Seeding the First Admin User](#seeding-the-first-admin-user)
5. [Running the Project](#running-the-project)
6. [Project Structure](#project-structure)
7. [Database & Migrations](#database--migrations)
8. [Useful Scripts](#useful-scripts)
9. [Testing & Linting](#testing--linting)
10. [API Documentation](#api-documentation)
11. [Authentication Flow](#authentication-flow)
12. [Troubleshooting](#troubleshooting)

---

## Prerequisites

| Tool | Version | Check command |
|------|---------|---------------|
| Node.js | **>= 20** (v22+ recommended) | `node --version` |
| npm | >= 10 | `npm --version` |
| Docker Desktop | latest | `docker --version` |
| Docker Compose | v2+ | `docker compose version` |
| Git | latest | `git --version` |

Oracle Instant Client is **not** required — the `oracledb` npm package uses
"thin mode" by default (pure JavaScript, no native binaries).

---

## Quick Start (Local Dev)

From the **project root** (`web-project/`):

### 1. Start infrastructure (Oracle + SeaweedFS)

```bash
docker compose up -d
```

This starts:
- **Oracle XE 21** on port `1521` (user: `recovo`, password: `recovo_dev_pwd`)
- **SeaweedFS master** on port `9333`
- **SeaweedFS volume** on port `8080`
- **SeaweedFS filer** on port `8888`

Verify Oracle is healthy:
```bash
docker compose ps
# Wait until oracle-db shows "healthy"
```

### 2. Backend setup

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` — see [Environment Variables](#environment-variables) below.
For local dev with mock AD, set `AD_MOCK_MODE=true`.

Sync the database schema (development mode only — creates tables from entities):
```bash
npm run schema:sync
```

Seed your first admin user:
```bash
npx tsx src/scripts/seedAdmin.ts <your-username>
```
See [Seeding the First Admin User](#seeding-the-first-admin-user).

Start the backend:
```bash
npm run dev
```
Backend runs at `http://localhost:5000`.

### 3. Frontend setup

```bash
cd frontend
npm install
cp .env.example .env
```

The frontend `.env` just needs:
```
NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

Start the frontend:
```bash
npm run dev
```
Frontend runs at `http://localhost:3000`.

### 4. Log in

Open `http://localhost:3000`, log in with the admin username you seeded and
the password configured in your `.env` (mock mode) or your real AD password.

---

## Environment Variables

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and fill in the values:

```env
# Server
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:3000

# Oracle Database (matches docker-compose.yaml defaults)
ORACLE_HOST=localhost
ORACLE_PORT=1521
ORACLE_SERVICE=XEPDB1
ORACLE_USER=recovo
ORACLE_PASSWORD=recovo_dev_pwd

# JWT (must be at least 32 characters)
JWT_SECRET=local-dev-secret-change-me-please-32chars-min
JWT_EXPIRES_IN=1d

# Active Directory / LDAP
# Even in mock mode, AD_URL must be set (format is validated at startup).
AD_URL=ldap://localhost:1389
AD_BIND_FORMAT=upn
AD_DOMAIN=
AD_BASE_DN=

# Mock AD — enables local login without a real AD/LDAP server.
# Set to true for local dev, false for staging/production.
AD_MOCK_MODE=true
AD_MOCK_PASSWORD=1452

# SeaweedFS (file storage)
SEAWEED_FILER_URL=http://localhost:8888
SEAWEED_TIMEOUT_MS=15000
MAX_UPLOAD_SIZE_BYTES=10485760
```

#### Key variables explained

| Variable | Purpose |
|----------|---------|
| `JWT_SECRET` | Signs JWT auth tokens. Must be >= 32 chars. Change for production. |
| `AD_MOCK_MODE` | `true` = skip real LDAP, use a hardcoded username list + shared password. Local dev only. |
| `AD_MOCK_PASSWORD` | The shared password all mock users authenticate with (default: `1452`). |
| `AD_URL` | LDAP server URL. In mock mode this is validated but never contacted. For the fake LDAP server: `ldap://localhost:1389`. |
| `AD_BIND_FORMAT` | `upn` (user@domain) or `dn` (uid=user,dc=...). Use `upn` for real AD, `dn` for the fake LDAP server. |
| `CLIENT_URL` | Frontend URL — used for CORS. Must match your frontend's actual port. |
| `SEAWEED_FILER_URL` | SeaweedFS filer endpoint for file uploads. |

### Frontend (`frontend/.env`)

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

This is the only variable the frontend needs. It points to the backend API.
The `NEXT_PUBLIC_` prefix makes it available in the browser.

---

## Seeding the First Admin User

The app requires at least one ADMIN user in the database to manage other users.
There is no HTTP endpoint for this — it's a CLI script run directly against the DB.

```bash
cd backend
npx tsx src/scripts/seedAdmin.ts <username>
```

You'll be prompted for a password. The script:

1. Connects to the database.
2. Checks the username doesn't already exist.
3. Verifies the credentials against AD (real AD, fake LDAP server, or mock mode —
   whichever is configured in your `.env`).
4. If valid, creates a `User` row with `role=ADMIN` and `isActive=true`.
5. The password is **never stored** — it's only used to confirm the account exists.

**In mock mode**, the username must be one of the allowed mock usernames:
`admin`, `m.belghait`, or `johndoe`, and the password must match `AD_MOCK_PASSWORD`.

After seeding, log in through the frontend with that username and password.
All further user management (creating USER accounts, additional admins) is done
through the app's Users module, gated to ADMIN role.

---

## Running the Project

### Development (hot reload)

**Backend** (from `backend/`):
```bash
npm run dev
```
Uses `tsx watch` — restarts on file changes. Runs at `http://localhost:5000`.

**Frontend** (from `frontend/`):
```bash
npm run dev
```
Next.js dev server with hot reload. Runs at `http://localhost:3000`.

### Production build

**Backend:**
```bash
cd backend
npm run build    # tsc → dist/
npm start        # node dist/server.js
```

**Frontend:**
```bash
cd frontend
npm run build
npm start
```

---

## Project Structure

```
web-project/
├── docker-compose.yaml       # Oracle DB + SeaweedFS
├── README.md                 # You are here
├── backend/
│   ├── .env.example          # Copy to .env
│   ├── package.json
│   ├── tsconfig.json
│   ├── eslint.config.ts
│   ├── vitest.config.ts
│   └── src/
│       ├── app.ts            # Express app setup (middleware, routes, Swagger)
│       ├── server.ts         # Entry point — boots DB + Express + cron jobs
│       ├── config/
│       │   ├── data-source.ts  # TypeORM DataSource (Oracle connection)
│       │   ├── env.ts          # Zod-validated environment variables
│       │   └── seaweed.ts      # SeaweedFS config
│       ├── constants/         # Shared constants (e.g. creance lifecycle)
│       ├── docs/
│       │   └── openapi.yaml    # OpenAPI 3.1 spec (served at /api/docs)
│       ├── entities/          # TypeORM entities (User, Client, Account, Creance, ...)
│       ├── middlewares/       # Express middleware (auth, RBAC, validation, error)
│       ├── migrations/        # TypeORM migrations
│       ├── modules/           # Feature modules (auth, users, clients, accounts, ...)
│       │   ├── auth/
│       │   ├── users/
│       │   ├── clients/
│       │   ├── accounts/
│       │   ├── creances/
│       │   ├── interactions/
│       │   ├── billing-import/
│       │   ├── payment-import/
│       │   ├── payments/
│       │   ├── notifications/
│       │   ├── relance-scheduler/
│       │   ├── relance-tracks/
│       │   ├── audit-logs/
│       │   └── files/
│       ├── scripts/          # CLI scripts
│       │   ├── seedAdmin.ts       # Bootstrap first admin user
│       │   ├── mock-ldap-server.ts # Fake LDAP server for local dev
│       │   └── wipeBiling.ts       # Wipe all Client + Creance data (--confirm required)
│       ├── tests/            # Vitest test files
│       ├── types/            # Shared TypeScript types
│       └── utils/            # Shared utilities (logger, AppError, JWT, etc.)
└── frontend/
    ├── .env.example
    ├── package.json
    ├── next.config.ts
    └── src/
        ├── app/              # Next.js App Router pages
        ├── components/       # React components (UI + feature)
        ├── hooks/            # Custom React hooks
        ├── lib/              # API client, auth, utilities
        │   ├── api/          # Per-module API functions
        │   └── auth/         # Session management
        └── types/            # Shared TypeScript types
```

---

## Database & Migrations

The project uses **TypeORM** with **Oracle Database**.

### Schema sync (development only)

In `NODE_ENV=development`, TypeORM's `synchronize: true` auto-creates/alters
tables to match your entities on startup. You can also run it manually:

```bash
cd backend
npm run schema:sync
```

> **Warning:** `synchronize` can drop columns to match entities. Never enable
> it on a shared/production database. It's development-only.

### Migrations (production-safe)

For staging/production, use migrations instead:

```bash
cd backend

# Generate a migration from entity changes
npm run migration:generate -- src/migrations/MigrationName.ts

# Run pending migrations
npm run migration:run

# Revert the last migration
npm run migration:revert
```

### Resetting local data

To wipe all Client and Creance rows (useful for re-importing fresh test data):

```bash
cd backend
npx tsx src/scripts/wipeBiling.ts --confirm
```

This deletes ALL rows in the `Creance` and `Client` tables inside a transaction.
The `--confirm` flag is required to prevent accidental data loss.

---

## Useful Scripts

### Backend (`cd backend`)

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server with hot reload (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled server from `dist/` |
| `npm test` | Run all tests (`vitest run`) |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Run ESLint with auto-fix |
| `npm run schema:sync` | Sync DB schema from entities (dev only) |
| `npm run migration:run` | Run pending DB migrations |
| `npm run migration:revert` | Revert the last migration |
| `npx tsx src/scripts/seedAdmin.ts <username>` | Seed first admin user |
| `npx tsx src/scripts/mock-ldap-server.ts` | Start fake LDAP server on port 1389 |
| `npx tsx src/scripts/wipeBiling.ts --confirm` | Wipe all Client + Creance data |

### Frontend (`cd frontend`)

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Next.js dev server |
| `npm run build` | Production build |
| `npm start` | Start production server |
| `npm run lint` | Run ESLint |

### Docker (from project root)

| Command | Description |
|---------|-------------|
| `docker compose up -d` | Start Oracle + SeaweedFS in background |
| `docker compose down` | Stop all containers |
| `docker compose down -v` | Stop and **delete all data volumes** (full reset) |
| `docker compose ps` | Check container status |
| `docker compose logs -f oracle-db` | Follow Oracle logs |

---

## Testing & Linting

### Backend tests

```bash
cd backend
npm test                    # Run all tests
npx vitest run              # Same as above
npx vitest run --reporter=verbose   # Verbose output
npx vitest run src/tests/creance_status_transitions.test.ts  # Single file
```

Tests use **Vitest** with mocked repositories (no real DB connection needed).
All 445+ tests run in seconds.

### Type checking

```bash
cd backend
npx tsc --noEmit            # Type-check without emitting files
```

### Linting

```bash
# Backend
cd backend
npm run lint

# Frontend
cd frontend
npm run lint
```

---

## API Documentation

The backend serves interactive Swagger UI docs at:

```
http://localhost:5000/api/docs
```

The spec is defined in `backend/src/docs/openapi.yaml` (OpenAPI 3.1).
It's parsed at boot time — if the file is empty or invalid, the server
refuses to start.

Key API routes:

| Route | Module |
|-------|--------|
| `POST /api/auth/login` | Auth |
| `POST /api/auth/logout` | Auth |
| `GET /api/auth/me` | Auth |
| `/api/users` | Users (ADMIN only) |
| `/api/clients` | Clients |
| `/api/accounts` | Accounts |
| `/api/creances` | Créances |
| `/api/interactions` | Interactions |
| `/api/billing-imports` | Billing import |
| `/api/payment-imports` | Payment import |
| `/api/payments` | Payments |
| `/api/notifications` | Notifications |
| `/api/relance-scheduler` | Relance scheduler |
| `/api/relance-tracks` | Relance tracks |
| `/api/audit-logs` | Audit logs |

---

## Authentication Flow

1. **User submits credentials** (username + password) to `POST /api/auth/login`.
2. **Backend verifies against AD/LDAP** — or the mock list if `AD_MOCK_MODE=true`.
3. **Backend checks the User whitelist** in the database (`User` entity, `isActive=true`).
   - AD authentication alone is not enough — the user must also exist in the DB.
4. **Backend issues a JWT** and sets it as an `httpOnly` cookie.
5. **Subsequent requests** include the cookie automatically; the `protect`
   middleware validates the JWT on protected routes.
6. **Role-based access** is enforced by `rbac.middleware` (ADMIN vs USER).

### Mock AD mode (local dev)

When `AD_MOCK_MODE=true`:
- No real LDAP server is contacted.
- Allowed usernames: `admin`, `mouhamed`, `mounib`.
- Password for all mock users: the value of `AD_MOCK_PASSWORD` (default: `1452`).
- The user must still exist in the DB (seed it with `seedAdmin.ts`).

### Fake LDAP server (alternative to mock mode)

For a more realistic local setup, you can run the fake LDAP server:

```bash
cd backend
npx tsx src/scripts/mock-ldap-server.ts
```

This starts a real LDAP server on `ldap://localhost:1389` with hardcoded users.
Set `AD_MOCK_MODE=false` and `AD_URL=ldap://localhost:1389` in your `.env`.

Mock users in the fake LDAP server:

| Username | Password |
|----------|----------|
| `admin` | `Mohamed123!` |
| `mohamed` | `1452` |
| `mounib` | `123!` |

---

## Troubleshooting

### "Invalid environment configuration" on backend startup

The backend validates all env vars with Zod at boot. Check:
- `JWT_SECRET` is at least 32 characters.
- `AD_URL` is set (even in mock mode — the format is validated).
- All `ORACLE_*` fields are filled in.
- `SEAWEED_FILER_URL` is a valid URL.

### Oracle connection errors

```bash
# Check if Oracle is running and healthy
docker compose ps

# If not healthy, check logs
docker compose logs oracle-db

# Full reset (WARNING: deletes all data)
docker compose down -v
docker compose up -d
# Wait ~30s for Oracle to initialize, then re-run schema:sync
```

### "NEXT_PUBLIC_API_URL is not set" on frontend

Copy the example env file:
```bash
cd frontend
cp .env.example .env
```

### Port already in use

- Backend default: `5000` (change via `PORT` in `backend/.env`)
- Frontend default: `3000` (Next.js picks the next available port if 3000 is busy)
- Oracle: `1521` (change in `docker-compose.yaml` if needed)

### SeaweedFS upload failures

```bash
# Check all SeaweedFS containers are running
docker compose ps seaweedfs-master seaweedfs-volume seaweedfs-filer

# Restart them
docker compose restart seaweedfs-master seaweedfs-volume seaweedfs-filer
```

### "User already exists" when seeding admin

The `seedAdmin.ts` script refuses to overwrite an existing user. If you need
to change a user's role, do it through the app's Users page (as an ADMIN),
or directly in the database.

### Database schema out of sync

After pulling new entity changes:
```bash
cd backend
npm run schema:sync    # dev only
# OR
npm run migration:run  # safe for any environment
```

### Resetting everything from scratch

```bash
# Stop and delete all Docker volumes
docker compose down -v

# Start fresh
docker compose up -d
# Wait for Oracle to be healthy

# Re-sync schema and seed admin
cd backend
npm run schema:sync
npx tsx src/scripts/seedAdmin.ts <username>
```
