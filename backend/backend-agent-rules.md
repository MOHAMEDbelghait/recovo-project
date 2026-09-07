# Backend — Agent Rules

## Project

Express + TypeScript + TypeORM + Oracle
All files use ESM imports with `.js` extensions.

> **Versioning rule:** Use the versions defined by the project (check `package.json`/lockfile first). When scaffolding a brand-new project from this template, determine the latest stable versions of Express, TypeORM, TypeScript, Zod, and Node.js before installing, rather than assuming versions from training data — then pin to what you installed.

---

## 1. Folder structure

```
src/
├── config/
├── entities/
├── modules/
├── middlewares/
├── utils/
├── migrations/
└── tests/
```

---

## 2. Module structure — always 3(+1) files

```
modules/
└── feature/
    ├── feature.routes.ts      ← Router definition + middleware chains
    ├── feature.controller.ts  ← Handles req/res mapping only, calls service
    ├── feature.service.ts     ← Handles all business logic + DB operations
    └── feature.types.ts       ← Houses Zod validation schemas and types
```

Controllers must never call a TypeORM repository directly.
Services must never access or reference `req`, `res`, or Express middleware.

---

## 3. Service return rules

Services return data only. Controllers own HTTP.

Services never:
- return a `Response`
- access `req`/`res`
- send HTTP responses or set status codes

Only controllers interact with Express directly.

---

## 4. No try/catch in controllers (Services are an exception)

Express catches async errors automatically in controllers and passes them directly to the global error middleware. Never wrap controller code in a try/catch block. Throw errors natively using `AppError`.

_Exception:_ Services may use try/catch blocks strictly to intercept database-level errors (like Oracle's `ORA-00001` unique constraint violation) and re-throw them as formatted `AppError` instances.

✅ CORRECT (Controller)
```
export const getAll = async (req: AuthRequest, res: Response) => {
  const data = await SomeService.getAll()
  res.status(200).json({ success: true, data })
}
```

❌ WRONG (Controller)
```
export const getAll = async (req: Request, res: Response) => {
  try {
    const data = await SomeService.getAll()
    res.json({ success: true, data })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
}
```

---

## 5. Always use AppError for errors

```
import { AppError } from "../../utils/AppError.js"
throw new AppError("Message here", statusCode)
```

Common codes:

- 400 — bad request / validation failure
- 401 — not authenticated
- 403 — forbidden (unauthorized role or unmet business precondition)
- 404 — resource not found
- 409 — conflict (duplicate entries)
- 500 — server error (avoid throwing this manually)

Error messages should be:
- actionable (tell the caller what to do or what went wrong in concrete terms)
- human-readable (no stack traces or raw driver errors in the message)
- never exposing internal implementation details (table names, file paths, stack internals)

Unexpected (non-AppError) errors must always be logged server-side before a generic response is returned to the client.

---

## 6. Logging

Never use `console.log()` in application code. Use the centralized logger.

Levels:
- `debug`
- `info`
- `warn`
- `error`

Log unexpected errors at `error` level before they're transformed into a client response. Use `debug`/`info` for normal operational flow, `warn` for recoverable/unexpected-but-handled situations.

The logger must accept and print the request correlation ID (see §38) rather than requiring it to be passed manually at every call site.

---

## 7. Auth — always use AuthRequest not Request

```
import { AuthRequest } from "../../middlewares/auth.middleware.js"
```

Access user properties via `req.user!.userId`, `req.user!.username`, etc.

Never use `req.user.id` — it is strictly mapped to `req.user.userId`.

`req.user` includes `userId`, `username`, and `role`. Use `requireRole(...)` from `rbac.middleware.ts` to gate ADMIN-only endpoints (e.g. user management). Only `ADMIN` and `USER` roles exist.

The current visibility model is **broad read, narrow write**:
- Detail reads by id (`GET .../:id`) for créances, clients, and accounts are open to every authenticated user regardless of assignment. Only a genuinely nonexistent id returns 404.
- List endpoints default to records assigned to the calling `USER`. An explicit assignment filter such as `assignedUserId=<another user>` or `unassigned=true` is honored for every role; this is the intentional browse-by-user capability.
- Writes remain assignment- and/or role-gated. Role-level `ADMIN` privileges bypass assignment gates and apply to any créance; resource-level `USER` write privileges apply only when `assignedUserId === req.user.userId`.
- ADMIN-only operations: user management, audit logs, billing import, payment import, créance (re)assignment and bulk assignment, and the relance-scheduler manual run.
- Status, blacklist, write-off, and manual relance-step changes on a créance are allowed for `ADMIN` OR the assigned `USER`. An unassigned `USER` or a `USER` assigned to a different créance is denied.
- Interaction creation and document upload are assignment-gated (assigned `USER` or `ADMIN`). Interaction edit remains creator-or-`ADMIN`. Document list/download remains open to any authenticated user.

Keep assignment checks for writes in the service layer, not controllers. Do not add assignment checks to detail reads by id.

---

## 8. REST API conventions

Use resource-based routes:

```
GET    /clients
GET    /clients/:id
POST   /clients
PATCH  /clients/:id
DELETE /clients/:id
```

Never create action-style routes like:

```
POST /getClients
POST /deleteClient
```

Nest sub-resources under their parent (`GET /clients/:id/creances`, `GET /clients/:id/interactions`) rather than inventing flat combined routes.

---

## 9. Middleware order in routes

```
router.use(protect)          // Always place first on protected route files — establishes that the caller is authenticated
router.use(requireRole(UserRole.ADMIN))  // Use for routes where every endpoint is admin-only; otherwise apply per-endpoint
```

`protect` establishes that the caller is authenticated. Add `requireRole(UserRole.ADMIN)` on admin-only routes or endpoints (e.g. user management). Only `ADMIN` and `USER` roles exist. Do not apply assignment middleware to detail reads by id: authenticated client, account, and créance detail reads are open across users. List services apply the default assigned-to-me scope for `USER` only when no explicit assignment filter is supplied. Apply domain-specific assignment or ownership gates only to the write endpoints that require them, and centralize the check's logic even if it is currently used in one place.

---

## 10. Response format — always consistent

Success with payload:
```
res.status(200).json({ success: true, data: result })
res.status(201).json({ success: true, data: result })
```

Success without payload:
```
res.status(200).json({ success: true })
```

Errors (handled by AppError + error middleware automatically):
```
throw new AppError("Not found", 404)
```

Paginated list responses — always the same shape:
```
res.status(200).json({
  success: true,
  data: items,
  pagination: {
    page,
    limit,
    total,
    totalPages,
    hasNext,
    hasPrevious
  }
})
```
Query params: `page` (default 1), `limit` (default 20, max 100). Reject or clamp values outside sane bounds instead of failing silently.

---

## 11. Database query rules

AI-generated TypeORM queries are often inefficient by default. Enforce:

- Prefer an explicit `select` over loading entire entities/relations — only fetch fields actually needed.
- Never eagerly load every relation by default (`relations: { ... }` should list exactly what's needed, not everything the entity has).
- Avoid N+1 queries — use `QueryBuilder` joins or a single `find`/`findOne` with the right `relations`, instead of looping with awaits.
- Prefer filtering, sorting, and counting in the database (via `find` options or `QueryBuilder`) over pulling everything into JavaScript.
- Always paginate list endpoints — no unbounded `find()`/`findAndCount()` on user-facing lists.

---

## 12. Caching

Cache expensive read endpoints. Invalidate the relevant cache entries immediately after any write that affects them.

Never cache authenticated, user-specific responses unless explicitly required for that endpoint — and if you do, key the cache by user, not globally.

---

## 13. Security

Always enable project-wide:
- Helmet
- CORS (explicit allowed origins, not `*` in production)
- Rate limiting
- Secure, httpOnly cookies (if cookies are used) — `secure` and `sameSite` set appropriately per environment

Never trust client input. Always validate request bodies, query params, and route params via the validate middleware — including on endpoints that feel "internal only."

### Rate limiting specifics
Apply rate limiting at minimum to:
- Auth endpoints (login, password reset)
- Any public-facing write endpoint with no other throttle

Keep limiter configuration centralized (e.g. `middlewares/rateLimit.middleware.ts`) rather than redefined per route.

---

## 14. Async rules

Independent async operations should run concurrently with `Promise.all(...)`.
Sequential `await` in a loop should only be used when each step genuinely depends on the previous one's result.

✅ CORRECT (independent operations)
```
const [client, creances] = await Promise.all([
  ClientsService.getById(id),
  CreancesService.getByClientId(id),
])
```

❌ WRONG (unnecessarily sequential)
```
const client = await ClientsService.getById(id)
const creances = await CreancesService.getByClientId(id)
```

---

## 15. Transactions for multi-step writes

Any operation that writes to more than one table where partial failure would leave inconsistent state (e.g. creating a créance + updating a client's total outstanding balance) must be wrapped in a TypeORM transaction using the DataSource's query runner or `manager.transaction(...)`.

**Inside the transaction:** database writes only.

**Outside the transaction:** emails, notifications, audit logs, cache invalidation — all as non-blocking fire-and-forget calls, never awaited inside the transaction callback.

```
const result = await AppDataSource.transaction(async (manager) => {
  const creance = await manager.getRepository(Creance).save({ ...data })
  await manager.getRepository(Client).decrement({ id: clientId }, "outstandingBalance", amount)
  return creance
})

audit({ ... }).catch(() => {})
sendEmail({ ... }).catch(() => {})
cache.invalidate(cacheKey).catch(() => {})
```

Keeping side effects out of the transaction prevents long-running transactions that hold DB locks.

---

## 16. Non-blocking side effects

Notifications, system audit logs, and mail dispatches must not block or delay processing the main client response. Always apply a fire-and-forget chain pattern:
```
AppDataSource.getRepository(Notification).save({ ... }).catch(() => {})
audit({ ... }).catch(() => {})
sendEmail({ ... }).catch(() => {})
```

---

## 17. Idempotency for sensitive write endpoints

Any endpoint that creates a financial or otherwise non-repeatable resource (créances, payment promises, legal filings) must guard against duplicate submission from client retries or double-clicks:

- Accept an optional `Idempotency-Key` header, or
- Enforce a natural uniqueness constraint (e.g. one pending action per client per day) and return the existing record instead of creating a duplicate on conflict.

Document which approach a given endpoint uses directly in its route file.

---

## 18. Audit sensitive actions

```
import { audit } from "../../utils/auditLogger.js"
```

Audit any action that changes state on a sensitive resource (auth events, créance/status changes, admin actions, billing sync runs). Define the specific action list per project, e.g.:

- AUTH_LOGIN, AUTH_LOGOUT
- CLIENT_CREATED, CLIENT_UPDATED
- CREANCE_CREATED, CREANCE_STATUS_CHANGED
- INTERACTION_LOGGED
- BILLING_SYNC_COMPLETED, BILLING_SYNC_FAILED
- ADMIN_ACTION

Audit calls must be non-blocking using `.catch(() => {})` (see #16).

```
audit({
  userId: req.user!.userId,
  action: "CREANCE_STATUS_CHANGED",
  entity: "CREANCE",
  entityId: creance.id,
  ipAddress: req.ip,
  userAgent: req.headers["user-agent"] as string,
  payload: { ...relevantFields },
}).catch(() => {})
```

---

## 19. TypeORM — decimal fields

TypeORM returns `decimal`/`numeric` columns as **strings** by default (to avoid floating-point precision loss) — never coerce them directly to a JS `number` for money amounts.

Wrap financial or numeric amounts (créance amounts, payment promises) using a decimal library (e.g. `decimal.js`), applied via an entity column transformer so services always work with a `Decimal` instance rather than a raw string or float:

```
@Column({
  type: "decimal",
  precision: 12,
  scale: 2,
  transformer: decimalTransformer, // to/from Decimal.js
})
amount: Decimal
```

Never store raw JS floats in decimal database fields.

---

## 20. ESM imports

All internal codebase imports must end explicitly with `.js` extensions:
```
import { AppError } from "../../utils/AppError.js"
import { AppDataSource } from "../../config/data-source.js" // ← named export, not default
```

Never use a default import for the DataSource:
```
import AppDataSource from "../../config/data-source.js" // ← WRONG
```

---

## 21. Validation

Define structural Zod schemas directly inside the module's types file:
`modules/feature/feature.types.ts`

Enforce payload requirements inside your routing pipeline using the validate middleware:
```
import { validate } from "../../middlewares/validate.middleware.js"
router.post("/", validate(CreateSchema), controller)
```

---

## 22. TypeORM entity conventions

- Primary Key IDs: Use one project-wide ID strategy consistently across all entities — `@PrimaryGeneratedColumn("uuid")` or an auto-increment column backed by an Oracle sequence. Pick one per project and don't mix strategies across entities.
- Timestamps: `@CreateDateColumn()` and `@UpdateDateColumn()`
- Enums: SCREAMING_SNAKE_CASE. Oracle has no native enum type — TypeORM stores enum columns as `VARCHAR2` with a CHECK constraint; verify the generated constraint after any enum change.
- Entity class names: PascalCase
- Entity fields: camelCase

---

## 23. Never expose sensitive fields

Ensure user/entity selection sets strictly exclude sensitive credentials (`passwordHash`, tokens, secrets, internal-only fields). Mark them `@Column({ select: false })` on the entity so they're excluded from `find`/`findOne` by default project-wide. Otherwise, explicitly drop them from every manual `select`:

```
select: {
  id: true,
  fullName: true,
  username: true,
  // never select passwordHash
}
```

---

## 24. Naming conventions

Files:
- Routes pipeline: `feature.routes.ts`
- Module controllers: `feature.controller.ts`
- Module business layers: `feature.service.ts`
- Data typing / Schemas: `feature.types.ts`
- Interceptors: `name.middleware.ts`
- System helper utilities: `camelCase.ts`

Objects/exports (PascalCase for classes/schemas/types, consistent suffixes):
```
CreateClientSchema
UpdateClientSchema
ClientService
ClientController
ClientRoutes
ClientResponse
```

---

## 25. Zod (v4+)

Use `result.error.issues` — not `result.error.errors`.
The `.errors` property does not exist in Zod v4+ and will throw at runtime. Re-verify this against whatever Zod version is actually installed, since error-object shape has changed across major versions before.

---

## 26. Deletion strategy

Always check references before deleting any resource.

Choose soft or hard deletion according to the project's data retention policy, rather than a fixed rule:
- When hard deleting: ensure referential integrity is preserved (no orphaned foreign keys).
- When soft deleting: consistently exclude inactive records from normal queries unless explicitly requested (e.g. an `includeInactive` flag).

Financial/audit-relevant domains (créances, payment history, interaction logs) should almost never hard-delete records even when they have no foreign key references — default to soft delete unless the project explicitly calls for hard deletion.

Response must always include: `{ id, permanent: true | false }`

---

## 27. Empty update guard

Before calling a repository's `update()`, verify the partial update object is not empty.
Some drivers silently no-op on an empty update object, masking bugs where the caller intended a change.
Build the data object conditionally and throw `AppError(400)` if there's nothing to update.

---

## 28. Date fields from Zod

Zod `datetime()`/`date()` returns a string, not a `Date` object.
Always convert before passing to TypeORM: `new Date(dto.someDate)`
TypeORM `date`/`timestamp` columns require a `Date` object, not an ISO string.

---

## 29. TypeORM + Oracle — connection & config

DataSource config lives at: `config/data-source.ts`, driven by validated env vars (see §30) — never hardcode connection details there.

Always import the single initialized `AppDataSource` instance — never instantiate a new `DataSource` ad hoc inside a module:
```
import { AppDataSource } from "../../config/data-source.js"
const repo = AppDataSource.getRepository(Client)
```

For schema-change workflow (sync vs. real migrations), see §37 — don't improvise a different process per module.

---

## 30. Environment variable validation

All required environment variables must be validated at startup via a Zod schema (e.g. `config/env.ts`), not accessed ad hoc via `process.env` throughout the codebase. Fail fast and loudly on boot if a required var is missing or malformed — never let a misconfiguration surface later as a runtime error mid-request.

```
import { z } from "zod"

const EnvSchema = z.object({
  ORACLE_HOST: z.string().min(1),
  ORACLE_PORT: z.coerce.number(),
  ORACLE_SERVICE: z.string().min(1),
  ORACLE_USER: z.string().min(1),
  ORACLE_PASSWORD: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  NODE_ENV: z.enum(["development", "production", "test"]),
  SEAWEED_FILER_URL: z.string().url(),
})

export const env = EnvSchema.parse(process.env)
```

---

## 31. Configuration rules

Never hardcode:
- URLs
- Secrets
- Timeouts
- Limits / magic numbers

Read all of the above from config (env-backed, validated per #30).

---

## 32. Constants

Business constants belong in `constants.ts` (or a per-module `feature.constants.ts` for module-specific values).

Never duplicate the same string literal or magic value across multiple files — define it once and import it.

---

## 33. Comments

Avoid obvious comments that restate what the code already shows.

Comment business reasoning — *why* a decision was made, a workaround exists, or a non-obvious constraint applies — not *what* the next line does.

---

## 34. Tests

When adding or changing an endpoint, add or update a corresponding test:

- Service-layer unit tests for business logic (mock the TypeORM repository/DataSource).
- At least one integration test per endpoint covering the success path and the primary failure path (validation error, not-found, or forbidden).

Tests live alongside the module or in a mirrored `tests/` structure — pick one convention per project and stay consistent within it.

---

## 35. General project-adaptation note

This file is a stack-level template (Express + TypeScript + TypeORM + Oracle). When starting a new project from it:

- Replace resource/entity names and audit action lists with the ones specific to the new project's domain. This project uses RBAC: roles are `ADMIN` and `USER` (`SCREAMING_SNAKE_CASE`, see rule 22). Any new module should gate admin-level actions with `requireRole(UserRole.ADMIN)` from `rbac.middleware.ts` rather than reinventing a per-module check. Follow the broad-read, narrow-write policy in §§7/9: detail reads are open, list defaults are assignment-scoped unless an explicit assignment filter is supplied, and writes retain their assignment/role gates.
- Determine actual latest stable versions of Express, TypeORM, Zod, TypeScript, and Node at scaffold time, then pin to what's installed rather than re-checking "latest" on every session.
- Pick a single ID strategy, deletion policy, and test-folder convention per project and apply it consistently — don't mix approaches within one codebase.
- Keep the structural rules (module layout, error handling, response format, transactions, idempotency, env validation, security defaults) as-is; these are stack conventions, not project-specific ones.

---

## 36. Service file size

When a `feature.service.ts` grows past ~300 lines or starts covering more than one clear sub-responsibility, split it rather than letting it sprawl:

```
modules/feature/
├── feature.routes.ts
├── feature.controller.ts
├── feature.service.ts          ← thin orchestrator, re-exports the split
├── feature.<subdomain>.service.ts
├── feature.<subdomain>.service.ts
└── feature.types.ts
```

Controllers should still only ever import from `feature.service.ts` — internal splits are an implementation detail, not a change to the module's public surface.

---

## 37. TypeORM schema sync vs. migrations

Do not use schema sync and real migrations interchangeably.

- **`npm run schema:sync`** (TypeORM `synchronize: true` / `DataSource.synchronize()`) — local/dev iteration only, against your own disposable local Oracle container. No migration history is recorded. Never run against a shared, staging, or production database — `synchronize` can drop and recreate columns/tables to match the entity definitions, silently destroying data.
- **`npm run migration:generate -- <DescriptiveName>`** followed by **`npm run migration:run`** — the only path for any schema change that will reach a shared database (staging, prod, or any DB other than your own local instance). Always give the migration a descriptive name (`add_creance_status_index`, not `update`), and commit the generated migration file to version control.

If it's ambiguous which database a command will target, stop and confirm rather than assuming — running `synchronize` against a shared database can silently drop columns.

---

## 38. Request correlation IDs

Every inbound request must carry a correlation/request ID for tracing across logs:

- Accept an inbound `X-Request-Id` header if present; otherwise generate one (e.g. `crypto.randomUUID()`) in a request-ID middleware placed before all other middleware.
- Attach it to `req` (e.g. `req.id`) and include it in every log line emitted during that request's lifecycle — the centralized logger (§6) should accept and print it, not require it to be passed manually at every call site.
- Echo it back in the response headers (`X-Request-Id`) so client and server logs can be correlated.

---

## 39. Rule conflicts

If a user request conflicts with one of these rules (e.g. asks for `console.log` debugging, an unpaginated list endpoint, or business logic inside a controller), do not silently comply or silently enforce the rule instead. Flag the conflict explicitly, state which rule it collides with, and ask how to proceed — unless the request is a trivial, obviously-intentional one-off (e.g. a throwaway debug script outside `src/`), in which case proceed and note the deviation.

---