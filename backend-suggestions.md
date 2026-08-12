# Backend Suggestions — from the Frontend Build (V1)

This file is a punch list for the backend developer, produced while building the V1 Next.js
frontend against the current API. **Nothing in this file has been implemented** — per the
project's ground rule, the frontend does not touch backend code. Each item below explains the
gap, why the frontend needs it, and a concrete proposed shape so it can be picked up directly.

Items are ordered by how much they block real (non-mocked) functionality in the portal.

---

## 1. `GET /api/auth/me` — read the current session

**Gap:** `POST /auth/login` returns `{ user: { id, username, role } }` once, at login time, and
sets an httpOnly cookie. There is no endpoint to re-fetch "who am I" on a page refresh — the
httpOnly cookie can't be read by client JS.

**Frontend workaround in place:** the `{id, username, role}` object returned at login is cached
in `localStorage` and trusted for rendering (nav gating, username display). Every real data call
still relies on the httpOnly cookie for actual auth — a `401` from any endpoint clears the cache
and redirects to `/login`. This is functional but has two real weaknesses: (1) if an admin
changes a logged-in user's role, the frontend won't reflect it until that user's next login, and
(2) a user who clears cookies but not `localStorage` sees a flash of "logged in" UI before the
first API call 401s.

**Ask:** a lightweight authenticated endpoint, e.g.:
```
GET /api/auth/me
→ 200 { success: true, data: { id, username, role } }   (same shape as User, minus isActive maybe)
→ 401 if no/invalid session
```
Reuses the exact `protect` middleware logic already in `auth.middleware.ts` (it already re-fetches
the user from the DB per request) — this would just be a thin controller exposing that lookup.

---

## 2. Créance edit endpoint (status + collector-owned fields)

**Gap:** The only write on a créance today is `PATCH /creances/:id/assign`. There is no way to
change `status` (e.g. PENDING → IN_PROGRESS → PAID) or any other collector-owned field. The
`openapi.yaml` description explicitly calls this out as "intentionally out of scope for this
pass," and `CREANCE_STATUS_CHANGED` already exists in `constants/auditActions.ts` — the audit
action was anticipated but the endpoint was never built.

**Frontend impact:** the "admin can edit a record and change values" requirement (role: admin /
backend `SUPER_USER`) has no endpoint to call. The frontend has built the edit form/modal on the
créance detail page (gated to `ADMIN`/`SUPER_USER`) and wires it to `PATCH /api/creances/:id`,
but that call currently 404s (no matching route) — the UI catches this and shows a
"this feature needs a backend update" message rather than a raw error.

**Ask:**
```
PATCH /api/creances/:id
Body: { status?: CreanceStatus, blacklistReason?: string | null }   (extend as needed)
```
- Gate: `requireRole(UserRole.ADMIN, UserRole.SUPER_USER)` — matches rule 7/9's existing pattern
  (the same two roles that can already assign).
- Should follow the same empty-update guard (rule 27), audit as `CREANCE_STATUS_CHANGED` (already
  defined), and should almost certainly reuse `canAccessCreance` scoping semantics the same way
  `files.controller.ts` does, so a `USER`-role caller (if ever allowed to hit this) can't edit a
  créance outside their assignment. Confirm whether `USER` should ever reach this at all — current
  frontend plan is no.

---

## 3. Interactions module (entity exists, no API)

**Gap:** `entities/Interaction.ts` fully models SMS/CALL/EMAIL/VISIT logs with notes, promised
amount/date — but there's no `modules/interactions/` at all. `INTERACTION_LOGGED` already exists
in `constants/auditActions.ts`.

**Frontend impact:** not built in V1 (no UI references it) — flagging now since it's a natural V2
feature (logging collector contact attempts against a créance) and the entity/audit-action
groundwork is already there.

**Ask (when prioritized):**
```
GET  /api/creances/:creanceId/interactions
POST /api/creances/:creanceId/interactions
```
Same assignment-scoping pattern as `files.routes.ts` (mounted as a sub-router under
`creances.routes.ts`, `canAccessCreance` check before any read/write).

---

## 4. Audit log read endpoint

**Gap:** `audit()` in `utils/auditLogger.ts` writes to `audit_logs` on nearly every state-changing
action already, but nothing reads it back. There's no `modules/audit/` and no route.

**Frontend impact:** the super-admin "audit trail view" requirement is **not built at all in V1**
per explicit user instruction — this section exists purely so the backend work is scoped and
ready when it's picked up next.

**Ask (when prioritized):**
```
GET /api/audit-logs?page=&limit=&userId=&entity=&action=&from=&to=
```
- Gate: `ADMIN` only (super-admin), matching the desired role model.
- Standard pagination shape (rule 10). Given `AuditLog.payload` is a CLOB, consider whether the
  list view should omit `payload` by default and require a `GET /audit-logs/:id` for the full
  record — worth deciding based on expected payload sizes.

---

## 5. Dashboard / stats endpoints

**Gap:** No dashboard module exists. The V1 frontend renders `/dashboard` with static/mock data
matching the provided screenshot, purely so the page shell, layout, and charts are ready.

**Frontend impact:** none of the dashboard's numbers are real. Every figure shown (debt-over-time
series, class-distribution donut, per-class amounts) is hardcoded mock data, clearly not backed by
`GET` calls.

**Ask (when prioritized):** the mockup implies at least:
```
GET /api/dashboard/debt-over-time?range=0-90|...&granularity=monthly|trimestre|semestre
GET /api/dashboard/class-distribution
```
"Class A/B/C" isn't a concept that exists anywhere in the current data model (`Client`, `Creance`)
— this needs a business definition (e.g. a debt-amount bucket, or a new classification field)
before it can be implemented. Flagging this as a modeling question, not just an endpoint gap.

---

## 6. Export endpoint

**Gap:** No server-side export exists. The mockup's "Export" button is built in V1 as a
**client-side CSV export of the currently loaded page only** (whatever rows are in the browser's
table at that moment) — not a real export of the full filtered dataset.

**Ask:** a proper `GET /api/creances/export?...same filters as list...&format=csv|xlsx` (streamed,
not loaded fully into memory) would let "Export" cover the *entire* filtered result set instead of
just the current page — meaningfully different from what V1 can offer client-side.

---

## 7. Missing spreadsheet columns (entity + parser + migration)

**Gap:** The billing export's own header row has more columns than either `Creance`/`Client`
store or `billing-import.parser.service.ts`/`ParsedBillingRow` capture. Cross-referencing the full
column list against what's actually persisted today:

| Source column | Persisted today? | Where |
|---|---|---|
| `custcode` | ✅ | `Creance.custcode` |
| `Nom_Compte` / `Prenom_Compte` | ✅ | `Client.lastName`/`firstName` (or org/contact/nameField1-2 depending on type) |
| `wilaya` | ✅ | `Client.wilaya` |
| `Adress` | ✅ | `Client.address` |
| `cs_type` | ⚠️ partially | `Client.type` is a **2-way** `INDIVIDUAL`/`ORGANIZATION` enum. The mockup screenshots show a **3-way** business category (Enterprise / Individual / SME) that doesn't exist anywhere in the model. |
| `Cs_Group` | ⚠️ parsed but not stored | Used transiently in `billing-import.service.ts` to resolve org name vs. contact name, then discarded — never persisted as a column. |
| `Cust_Active_Date` | ❌ | not parsed, not stored |
| `Cust_Deact_Date` | ❌ | not parsed, not stored |
| `Birthdate` | ❌ | not parsed, not stored |
| `Card_Num` | ✅ | `Creance.cardNum` |
| `Num_Registre` | ✅ | `Client.registryNumber` |
| `Commercial` | ❌ | not parsed, not stored |
| `Tot_Facture` | ❌ | not parsed, not stored (note: distinct from `Tot_Facture_In`, which *is* stored — confusingly similar names, worth double-checking with the business what the actual difference is) |
| `Tot_Facture_In` | ✅ | `Creance.amount` |
| `Tot_Facture_Dp` | ❌ | not parsed, not stored |
| `Tot_Facture_Co` | ❌ | not parsed, not stored |
| `Nbre_Facture_Payer` | ❌ | not parsed, not stored |
| `Nbre_Facture_Impayer` | ✅ | `Creance.unpaidInvoiceCount` |
| `montant_eng` | ✅ | `Creance.engagedAmount` |
| `total_gc` | ❌ | not parsed, not stored |
| `REASON_BLACKLIST` | ✅ | `Creance.blacklistReason` |
| `references BL` | ❌ | not parsed, not stored |

**Frontend impact:** the `/clients` table is built with the **full** column set from the mockups
(per user decision) so the UI/column-picker matches the spec exactly. Every column marked ❌ above
renders as a `—` placeholder in the table until the backend actually returns it — these are not
bugs, they're expected placeholders.

**Ask:** for each ❌ row, a decision is needed on whether it's needed for V1.5, and if so: add the
column to `Creance` or `Client` (whichever is the natural owner), map it in
`billing-import.parser.service.ts` / `ParsedBillingRow`, and generate a migration (per rule 37 —
`migration:generate`, not `schema:sync`, once this reaches a shared DB). The `cs_type` 3-way
category in particular needs a business decision first (is "Enterprise vs SME" a new field, or a
relabeling of existing `Cs_Group` values?) before it's just a mechanical add.

---

## 8. Créance-assignment role gate will need to change when "assign to user" ships

**Gap:** `PATCH /creances/:id/assign` is currently gated to `requireRole(UserRole.ADMIN,
UserRole.SUPER_USER)`. Per the desired V1 role model (super-admin = `ADMIN` assigns bad payers to
users; admin = `SUPER_USER` edits records but does **not** assign), this should become
`ADMIN`-only once the "assign a bad payer to a user" feature is actually built in the frontend
(explicitly deferred by the user for now — no assign UI exists in V1).

**Not urgent** — flagging now so it isn't missed when that feature is picked up. No frontend code
currently exercises this endpoint.

---

## 9. `.env.example`

**Gap:** `backend/` has no `.env.example`, `.env.sample`, or similar — required env vars had to be
reverse-engineered from `config/env.ts` (`EnvSchema`) to write the local setup guide
(`LOCAL_SETUP.md` at the repo root covers the exact values used for local dev, including
`AD_MOCK_MODE=true`).

**Ask:** add a `backend/.env.example` mirroring `EnvSchema` with placeholder/dev-safe values
(especially `AD_MOCK_MODE=false` as the safe default, with a comment explaining the mock-login
path for local dev) so onboarding doesn't require reading `env.ts` line by line.

---

## 10. Backend tests exist but aren't runnable

**Gap:** `src/tests/files_and_scoping.test.ts`, `scoping_and_creances.test.ts`, and
`integration.test.ts` exist, but `package.json` has:
- no `test` script
- no test runner as a dependency (no `vitest`/`jest`/`mocha` in `devDependencies`)

**Ask:** wire up a runner (Vitest is a natural fit given the ESM + TypeScript + `tsx` setup already
in use) and add `"test": "vitest run"` (or equivalent) to `package.json` so these tests are part of
CI/local verification rather than dead code.

---

## 11. Optional: server-side user column-preferences

**Gap:** the `/clients` table's column order/visibility/widths are persisted in the frontend via
`localStorage`, keyed per-username. This works per-browser but doesn't follow a user across
devices, and is lost if they clear browser storage.

**Ask (nice-to-have, not blocking):**
```
GET   /api/users/me/preferences
PATCH /api/users/me/preferences   Body: { clientsTablePrefs: {...} }
```
A generic JSON blob column on `User` (or a separate `UserPreference` entity) would be enough —
the frontend doesn't need the backend to understand the shape, just to store/return it.

---

## 12. No `GET /creances/:id` — single-créance reads only work via the parent client

**Gap:** `creances.routes.ts` only exposes `GET /` (paginated list) and `PATCH /:id/assign` — there
is no way to fetch one créance by id directly. The only real path to a single créance's full
record is `GET /clients/:id`, which returns the client plus **all** of its créances
(`ClientDetail.creances`), from which the frontend picks out the one it wants by id.

**Frontend impact:** the créance detail page is routed by **client id**, not créance id
(`/clients/[clientId]?creance=<creanceId>`), specifically so it stays deep-link/refresh-safe via
the real `GET /clients/:id` endpoint. This works fine and arguably matches the domain model better
(a client's créances shown together) — but it means there's no cheap, direct way to fetch or link
to "this one créance" without going through its client. Worth confirming this routing shape is
fine long-term, or adding `GET /creances/:id` (assignment-scoped like the list endpoint) if a
créance-first URL is ever needed.

---

## 13. No server-side filters on `GET /creances` for wilaya, type, or minimum debt

**Gap:** `ListCreancesQuerySchema` supports `status`, `assignedUserId`, and `unassigned` — nothing
for the client's `wilaya`/`type`, or a minimum `amount` threshold.

**Frontend impact:** the `/clients` page's Wilaya, Type, and Min Debt filters (matching the
mockup) can only filter **the currently loaded page** of créances (client-side), not the full
dataset — see `lib/clients-filters.ts`. The page fetches the maximum page size (100) specifically
to make this less noticeable, but it's not equivalent to a real server-side filter, and results
are wrong the moment there's more than one page of data. Since `wilaya`/`type` live on `Client`,
not `Creance`, this likely needs either a join in `CreancesService.list` or a documented decision
to filter via `GET /clients` instead (which doesn't support amount thresholds either today).

---

## 14. No `GET /creances/:creanceId/documents` — can't list a créance's existing documents

**Gap:** `files.routes.ts` has `POST /` (upload) and `GET /:fileId` (download one, by id) but no
list endpoint. A document's `fileId` is only ever returned once, in the upload response — there's
no way to discover what's already attached to a créance without already knowing every `fileId`.

**Frontend impact:** the créance detail page's Documents tab can only show documents uploaded
**during the current browser session** (tracked in local component state right after a successful
upload) — it cannot show documents uploaded earlier, by another user, or in a previous session.
This is a real, visible gap, not a cosmetic one: reopening the same créance later shows an empty
document list even if files exist in SeaweedFS.

**Ask:** `GET /creances/:creanceId/documents` returning the `Document` metadata rows for that
créance (paginated per rule 10 if volume warrants it), scoped the same way upload/download already
are (`canAccessCreance`).
