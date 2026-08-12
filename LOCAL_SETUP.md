# Local Setup — Install, Configure, and E2E Test the Portal

This gets the whole stack — Oracle + SeaweedFS (infra), the Express backend, and the Next.js
frontend — running on your machine, with mocked AD login so you don't need real Active Directory
to test all three roles end-to-end.

> This guide was written alongside the build but **could not be run against a live backend in the
> build environment** (no Docker daemon available there). Everything below is derived directly
> from the actual backend config/scripts (`backend/src/config/env.ts`, `backend/src/scripts/
> seedAdmin.ts`, `docker-compose.yaml`) — but treat this as unverified until you run it once
> yourself, and tell me if any step doesn't match reality so I can fix this file.

## Prerequisites

- Node.js 20+ and npm
- Docker Desktop (running) — for the Oracle DB and SeaweedFS containers
- Nothing else — AD is mocked, so no real Active Directory/LDAP is needed for local dev

## 1. Start the infrastructure (Oracle + SeaweedFS)

```bash
cd recovo
docker compose up -d
```

This starts three SeaweedFS components and an Oracle XE container (`docker-compose.yaml`). Oracle
takes 30–90 seconds to become healthy on first boot (it's initializing the database). Watch it:

```bash
docker compose ps
# wait until web-project-oracle shows "healthy"
```

## 2. Configure and run the backend

There's no `.env.example` in `backend/` yet (flagged in `backend/backend-suggestions.md` #9), so
create `backend/.env` with these values — they match `docker-compose.yaml` and enable mocked AD
login:

```env
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:3000

ORACLE_HOST=localhost
ORACLE_PORT=1521
ORACLE_SERVICE=XEPDB1
ORACLE_USER=recovo
ORACLE_PASSWORD=recovo_dev_pwd

JWT_SECRET=local-dev-secret-change-me-please-32chars-min
JWT_EXPIRES_IN=7d

# AD is mocked for local dev — AD_URL is still required by env validation even though it's never
# actually contacted while AD_MOCK_MODE=true.
AD_URL=ldap://localhost:1389
AD_MOCK_MODE=true
AD_MOCK_PASSWORD=1452

SEAWEED_FILER_URL=http://localhost:8888
```

`ORACLE_SERVICE=XEPDB1` is the default pluggable-database service name for the `gvenzl/oracle-xe`
image used in `docker-compose.yaml` — if the backend fails to connect, check the container's boot
log for the actual service name it reports.

Install and run:

```bash
cd backend
npm install
npm run dev
```

With `NODE_ENV=development`, TypeORM's `synchronize` is on (`config/data-source.ts`), so the
schema (users, clients, creances, documents, audit_logs, billing_sync_logs) is created
automatically on first boot — no migration step needed for local dev.

Confirm it's up: `http://localhost:5000/api/docs` should show the Swagger UI.

### Bootstrap the first super-admin

The app has no users yet, so nothing can log in until one exists. Run the seed script — it
verifies the username/password against the same mocked-AD path real login uses, then creates an
`ADMIN` (super-admin) account:

```bash
npx tsx src/scripts/seedAdmin.ts admin
# prompted for a password — enter: 1452  (AD_MOCK_PASSWORD above)
```

`admin` is one of the three usernames the mock AD accepts (`m.belghait` and `johndoe` are the
other two — see `modules/auth/auth.service.ts`'s `MOCK_AD_USERNAMES`). All three share the same
mock password, `1452` (or whatever you set `AD_MOCK_PASSWORD` to).

## 3. Configure and run the frontend

```bash
cd frontend
cp .env.local.example .env.local   # already points at http://localhost:5000/api — adjust if you changed PORT
npm install
npm run dev
```

Open `http://localhost:3000`. **Use `localhost`, not `127.0.0.1`** — the backend's session cookie
is scoped to the hostname it was set for, and the two aren't interchangeable.

## 4. Exercise all three roles end-to-end

1. **Log in as `admin` / `1452`** — this is the seeded super-admin (backend role `ADMIN`, shown in
   the UI as **Super Admin**). You should land on `/clients` with a `Users` item in the sidebar.
2. Go to **Users** (super-admin only) → **Add user**:
   - Add `m.belghait` as **Admin** (backend role `SUPER_USER`)
   - Add `johndoe` as **User** (backend role `USER`)
3. **Log out, log in as `m.belghait` / `1452`.** You should see `/clients` and `/dashboard`, but
   **no** `Users` sidebar item, and the créance detail page's Edit tab should be visible (pending
   the backend endpoint — see below). Import Excel should still be visible (both Super Admin and
   Admin can import).
4. **Log out, log in as `johndoe` / `1452`.** Read-only: no Import Excel button, no Edit tab on
   créance detail, no Users nav item. The `/clients` list should be empty until a créance is
   assigned to this user — assignment isn't built in V1 (see `PORTAL_CONTEXT.md`), so as `admin`
   or `m.belghait` you'd currently need to assign via a direct API call
   (`PATCH /api/creances/:id/assign`, e.g. through `/api/docs`) to populate `johndoe`'s view.

## 5. Get sample data in

The `/clients` list is empty until a billing export is imported. As `admin` or `m.belghait`, use
**Import Excel** with an `.xlsx` file whose header row includes at minimum: `custcode`, `cs_type`,
`Tot_Facture_In`, `Nbre_Facture_Impayer` (the columns `billing-import.parser.service.ts` actually
requires — see `backend/backend-suggestions.md` #7 for the full list of columns the mockups show
that the backend doesn't parse/store yet).

## Debugging

- **Backend logs**: `winston`-based, printed to the terminal running `npm run dev` (see
  `utils/logger.ts`). Every log line includes the request correlation id
  (`X-Request-Id` header) — grab it from a failed API response's `requestId` field to find the
  matching log line.
- **HTTP request logs**: `morgan` prints one line per request to the same terminal.
- **Inspect the Oracle DB directly**:
  ```bash
  docker exec -it web-project-oracle sqlplus recovo/recovo_dev_pwd@//localhost:1521/XEPDB1
  ```
  Then e.g. `SELECT * FROM users;` or `SELECT * FROM creances;`.
- **Frontend errors**: browser devtools console/network tab. API errors surface via the shared
  `ApiError` (see `frontend/src/lib/api/client.ts`) — check the response body's `message` and
  `requestId` fields, then grep the backend log for that request id.
- **"Editing créances" always fails**: expected — there's no backend endpoint for it yet
  (`backend/backend-suggestions.md` #2). The UI should show a specific "requires a backend update"
  message, not a raw error; if it doesn't, that's a real frontend bug.
- **Login works but immediately bounces back to `/login`**: usually a cookie/host mismatch (see
  the `localhost` vs `127.0.0.1` note above) or `CLIENT_URL` in `backend/.env` not matching the
  frontend's actual origin (CORS `credentials` requires an exact match, not `*`).
- **Reset the local database completely**:
  ```bash
  docker compose down -v   # -v also removes the Oracle data volume
  docker compose up -d
  # re-run seedAdmin.ts once Oracle is healthy again
  ```
- **Backend automated tests**: `src/tests/*.test.ts` exist but currently have no test runner wired
  up (`backend/backend-suggestions.md` #10) — there's no `npm test` to run yet.
- **Frontend checks**: `npm run lint` and `npm run build` in `frontend/` (both pass as of this
  build — `next build` succeeds and produces one dynamic route, `/clients/[id]`, everything else
  static).

## Known limitations to expect while testing (not bugs)

See `backend/backend-suggestions.md` for the full list. The ones most likely to surface while
clicking around: the Dashboard page is entirely mock data; several `/clients` table columns always
show `—` (no backend field exists for them yet); the Documents tab on a créance only shows files
uploaded during the current browser session (no list endpoint exists yet); and créance assignment
has no UI at all in V1.
