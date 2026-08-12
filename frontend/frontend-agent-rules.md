# Frontend — Agent Rules

## Project

Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui.
Talks to the existing Express backend in `../backend` over HTTP — see `backend/src/docs/openapi.yaml`
for the authoritative API contract and `PORTAL_CONTEXT.md` (repo root) for the business/role
context. **This project never modifies backend code** — gaps go in `backend/backend-suggestions.md`.

> **Versioning rule:** determine the latest stable versions of Next.js, React, TypeScript,
> TanStack Query/Table, and shadcn/ui at scaffold time rather than assuming from training data,
> then pin to what was actually installed (same principle as the backend rules file).

---

## 1. Folder structure

```
src/
├── app/                    ← Next.js App Router routes (one folder per route segment)
├── components/
│   ├── ui/                 ← shadcn/ui primitives (generated, don't hand-edit beyond shadcn's own patterns)
│   └── <feature>/          ← feature-specific components, colocated by domain (clients, dashboard, users)
├── lib/
│   ├── api/                ← one file per backend resource (auth.ts, clients.ts, creances.ts, users.ts) — the ONLY place fetch/axios calls happen
│   ├── auth/                ← session cache (localStorage), RBAC helpers
│   └── utils.ts
├── hooks/                   ← shared hooks (useSession, usePermissions, useColumnPrefs, ...)
└── types/                   ← TypeScript types mirroring backend response shapes
```

Components never call `fetch`/`axios` directly — always through a `lib/api/*` function, wrapped by
a TanStack Query hook. This mirrors the backend's own controller/service split: components are the
"controller" (render + user interaction), `lib/api/*` is the "service" (talks to the outside
world).

---

## 2. API client

One axios instance (`lib/api/client.ts`), `baseURL: process.env.NEXT_PUBLIC_API_URL`,
`withCredentials: true` (the backend's session is an httpOnly cookie — every request needs
credentials sent, including cross-port local dev).

A single response interceptor handles the backend's two response shapes (rule 10 in the backend
rules — success responses are `{ success, data, pagination? }`, errors are
`{ status, message, requestId }`, not `{ success: false, ... }`): unwrap `data` on success, throw a
typed `ApiError` (carrying `message` and `status`) on failure so calling code never branches on the
raw shape.

A global 401 handler: any response with status 401 clears the cached session (see §3) and redirects
to `/login`. Do not scatter 401 handling per-call-site.

---

## 3. Auth — session cache workaround

The backend has no `GET /auth/me` (flagged in `backend-suggestions.md`). `POST /auth/login`
returns `{ user: { id, username, role } }` once; cache it in `localStorage` under a single fixed
key via `lib/auth/session.ts`. This cached object is **for rendering only** — never treat its
presence as proof of a valid session. Every protected page still depends on its data calls actually
succeeding; a 401 from any of them clears the cache and redirects (§2). On app boot, if no cached
session exists, redirect to `/login` before rendering protected content (avoids a flash of gated
UI); if one exists, render optimistically while the first query resolves.

Never store the session cookie's value itself client-side — it's httpOnly and inaccessible by
design; don't work around that.

---

## 4. RBAC — one source of truth

`lib/auth/permissions.ts` exports:
- `ROLE_LABELS: Record<UserRole, string>` — `{ ADMIN: "Super Admin", SUPER_USER: "Admin", USER: "User" }`. Never hardcode a role label string anywhere else.
- `can(role, action)` — a single function every gate (nav item, button, route) calls. Actions are a
  fixed union type (`"IMPORT_EXCEL" | "EDIT_CREANCE" | "MANAGE_USERS" | ...`), not raw role checks
  scattered through components. See the permission matrix in `PORTAL_CONTEXT.md` — `can()` must
  match it exactly, and any change to the matrix updates both files together.

This is UX-layer gating only. It is never a substitute for backend enforcement — see §12
(security). When wiring an action that has no backend endpoint yet (créance edit), still gate it
with `can()` so the UI is consistent, but the failure handling (§9) is what actually protects
against a false sense of completion.

---

## 5. Server state — TanStack Query

All server data goes through TanStack Query (`useQuery`/`useMutation`), never `useEffect` +
`useState` for fetching. Query keys are structured arrays (`["creances", { page, filters }]`) so
invalidation is targeted, not a blanket refetch-everything.

Mutations that change data another view depends on must invalidate the relevant query keys on
success (e.g. creating a user invalidates `["users"]`), mirroring the backend's own cache
invalidation discipline (backend rule 12).

---

## 6. Forms

react-hook-form + zod, one schema per form colocated with its component. Validate client-side for
UX, but never assume the client-side schema is sufficient — the backend's own Zod schemas (rule 21
in the backend rules) are the real validation; a form's job is to give fast feedback and shape the
payload the API actually expects, not to be trusted as the security boundary.

---

## 7. Tables — TanStack Table

The `/clients` table is the reference implementation for any future data grid in this app:
- Column definitions in a dedicated `columns.ts` per table, not inlined in the page component.
- Column **visibility**, **order**, and **widths** persist per-user in `localStorage`
  (`hooks/useColumnPrefs.ts`, keyed by `columnPrefs:<username>:<tableId>`) and are restored on
  mount before first paint where possible (read `localStorage` synchronously in an initializer, not
  in a `useEffect`, to avoid a visible layout shift).
- Frozen/pinned columns use TanStack Table's built-in column pinning (`columnPinning` state), not a
  hand-rolled CSS hack — keeps drag-reorder and pinning from fighting each other.
- Every list table gets an explicit empty state and an explicit error state — never let a failed
  query render an empty-looking table indistinguishable from "no results."

---

## 8. Styling

Tailwind CSS + shadcn/ui components. Match the mockups' visual language (the Ooredoo red/white
brand, card-based layout, pill-shaped filter buttons) via Tailwind theme tokens
(`tailwind.config`), not one-off inline colors — if a color is used more than once, it's a token.

Dark mode via `next-themes`, class-based (`dark:` variants) — every new component must be checked
in both themes, not just designed against the light mockups.

---

## 9. Error handling for known-incomplete backend features

Some V1 UI (créance edit, in particular) calls a backend endpoint that doesn't exist yet. These
calls must not be indistinguishable from a generic network failure:
- Catch the specific case (404 / route-not-found) for these known-pending endpoints and show a
  clear, specific message ("Editing créances requires a backend update — see
  backend/backend-suggestions.md"), not a generic "Something went wrong."
- Track which endpoints are pending in one place (`lib/api/PENDING_ENDPOINTS.ts` or similar) so
  it's obvious, when the backend ships the real endpoint, exactly which frontend code to unwire.

---

## 10. Loading/empty/error states

Every data-driven view has three explicit states beyond the happy path: loading (skeletons, not a
bare spinner for anything table-shaped), empty (a real empty state with copy, not just an empty
table), and error (retry affordance, not a silent failure). Toasts (shadcn `sonner`/`toast`) for
mutation results (success and failure), not for read errors — inline states handle those.

---

## 11. Naming conventions

- Route folders: `kebab-case` (App Router convention).
- Components: `PascalCase.tsx`, one component per file, named the same as the file.
- Hooks: `useCamelCase.ts`.
- API modules: `lib/api/<resource>.ts`, plural resource name matching the backend route
  (`creances.ts`, `clients.ts`, `users.ts`).
- Types mirroring a backend entity/DTO: same name as the backend's type where one exists
  (`CreanceFull`, `ClientSummary`) so the two codebases stay conceptually aligned even without
  shared code.

---

## 12. Security

Frontend RBAC (§4) is UX only. Treat every backend response as the actual authority — if a gated
action's API call somehow succeeds for a role the UI says shouldn't have it, that's a backend bug
to flag, not something to "fix" by hiding it harder client-side.

Never store secrets, tokens, or the session cookie value in `localStorage` — only the non-sensitive
`{id, username, role}` display cache (§3). Sanitize/escape any user-supplied text rendered as HTML
(none expected in V1, but don't introduce `dangerouslySetInnerHTML` casually if a future feature
adds rich text). File uploads (billing import, documents) rely entirely on the backend's own
validation (file type, size) — client-side checks are UX convenience, not the guard.

---

## 13. Environment variables

`NEXT_PUBLIC_API_URL` — required, points at the backend (`http://localhost:5000/api` for local
dev). Never hardcode the backend URL anywhere else. Validate required env vars fail loudly at build
time where practical (Next.js's own env handling), matching the backend's fail-fast philosophy
(backend rule 30).

---

## 14. Rule conflicts

If a request conflicts with one of these rules, or requires touching backend code, do not silently
comply — flag the conflict explicitly (which rule, why) and confirm how to proceed, same policy as
backend rule 39.
