# Project Notes for Agents

## Local development Oracle setup

- TypeORM `synchronize` is disabled in `backend/src/config/data-source.ts` to avoid
  destructive auto-alterations on a shared Oracle database.
- Start the backend with `npm run dev` once `ORACLE_*` env vars are configured.
- Apply migrations with `npm run typeorm -- migration:run` when the Recovery Process
  tables need to be created on a connected database.

## Verification commands

Backend (run from `backend/`):
- `npm run build` — TypeScript compile check.
- `npm run lint` — ESLint (currently 4 pre-existing warnings; 0 errors expected).
- `npm run test -- --run` — Vitest unit tests.

Frontend (run from `frontend/`):
- `npm run build` — Next.js production build + type check.
- `npm run lint` — ESLint.
- `npm run test` — Vitest unit tests.

## Recovery Process domain

The first architectural migration from fixed `relanceTrackId` values to a
configurable, versioned `RecoveryProcess` model is implemented.

- Persisted relationship: `Creance.recoveryProcessVersionId`.
- `relanceTrackId` is now always `null` on list/detail/rollup responses; it is a
  deprecated read-only compatibility field. No runtime code maps version ids to
  `TRACK_A..D`.
- Daily digest and relance progress resolve action/actor/labels from the pinned
  `RecoveryProcessVersion.steps` and `RecoveryProcess.name`.
- Old endpoints (`GET /relance-tracks`, `POST /relance-scheduler/run`) remain as
  compatibility/execution layers over Recovery Process versions.
- `POST /relance-scheduler/run` now returns `byVersion: Record<string, ...>`
  keyed by `RecoveryProcessVersion.id` instead of `byTrack` keyed by Track A/B/C/D.
- Action execution (email/SMS/letter/call providers) is intentionally NOT
  implemented in this phase.

## Migration

`backend/src/migrations/1789113174785_add_recovery_processes_and_migrate_tracks.ts`
creates `recovery_processes`, `recovery_process_versions`, and
`recovery_process_steps`, seeds the default process/versions, migrates legacy
`relanceTrackId` values to `recoveryProcessVersionId`, drops `relanceTrackId`,
and reports unmigratable records.

Migration ordering is compatible with
`1787800000000_add_immutable_creance_relance_track.ts`.

`backend/src/migrations/1789200000000_add_recovery_process_priority_and_constraints.ts`
adds `priority` to `recovery_processes` and adds unique constraints on
`(recoveryProcessId, versionNumber)` and `(recoveryProcessVersionId, stepIndex)` plus
a check that `durationValue > 0`.

## Recovery Process audit notes (post-audit)

- Version immutability is enforced in `RecoveryProcessesService` by counting
  referencing `Creance` rows and by the `isImmutable` flag. Any attempt to edit
  conditions/steps of a used version throws 409 and self-heals the immutable flag.
- No DELETE endpoint or service method exists for processes/versions. The
  Recovery Process entities are referenced by `Creance.recoveryProcessVersionId`;
  explicit deletion is not implemented. Foreign keys are declared in the migration
  without `ON DELETE CASCADE` so Oracle defaults to no-action behavior.
- Deactivation is done by setting `RecoveryProcess.status = INACTIVE`. The version
  selector (`selectRecoveryProcessVersion`) reads all `ACTIVE` processes, ordered
  by `priority` (highest first), so deactivated processes are never assigned to new
  Créances. Existing Créances keep their pinned version.
- All remaining `relanceTrackId` / `TRACK_A..D` references are either migration
  history, tests, OpenAPI documentation, or read-only display labels derived
  from `recoveryProcessVersionId`.

## Recovery Process condition-builder UI

- Admin pages: `/admin/recovery-processes` (list) and `/admin/recovery-processes/[id]`
  (detail with version conditions).
- Condition builder: `frontend/src/components/recovery-processes/condition-builder.tsx`
  edits nested AND/OR groups and leaf conditions with field/operator/value controls.
- Supported condition fields are `AMOUNT`, `UNPAID_INVOICE_COUNT`, and
  `CUSTOMER_TYPE` (`INDIVIDUAL` or `ORGANIZATION`).
- It uses the exact backend condition schema (`RecoveryConditionGroup/Leaf`) and
  saves through `PATCH /api/recovery-processes/versions/:versionId/conditions`.
- Immutable versions are read-only and show a lock reason; mutable versions have
  inline validation before save.

## Recovery Process step-builder UI

- Step builder: `frontend/src/components/recovery-processes/step-builder.tsx` edits
  the ordered `RecoveryProcessVersion.steps` list.
- Each step card shows step index, action-type select, duration input, and
  duration-unit select with up/down/remove controls.
- `frontend/src/components/recovery-processes/step-builder.utils.ts` reindexes
  steps on every change so `stepIndex` is always contiguous and converts the
  in-memory view to `RecoveryProcessStepInput[]` for saving.
- Saves through `PATCH /api/recovery-processes/versions/:versionId/steps`.
- Validation: `durationValue` must be a positive integer, `durationUnit`/`actionType`
  must be supported values, `stepIndex` values must be contiguous starting at `0`,
  and at least one step must exist.
- Immutable versions render the step list as read-only and disable all controls.
- **Supported user-configurable action types:** `SMS`, `EMAIL`, `REMINDER_CALL`.
  `PLACEHOLDER` is retained for legacy pinned versions and is **not** selectable
  in the StepBuilder. Existing V1 steps with `PLACEHOLDER` remain visible and
  continue to display their preserved `legacyActionLabel`.
- **Action display labels** are centralized in `backend/src/constants/recoveryProcess.ts`
  (`RECOVERY_ACTION_DISPLAY_LABELS` + `getRecoveryActionDisplayLabel`) and in
  `frontend/src/types/recovery-process.ts` (`RECOVERY_ACTION_TYPE_LABELS`), so
  `SMS`, `EMAIL`, and `REMINDER_CALL` render consistently across list, detail,
  account, client, and step-builder UIs.

## Recovery execution lifecycle

- New créances get a matching `RecoveryProcessVersion` from `selectRecoveryProcessVersion`.
  The selector reads all `ACTIVE` processes, picks the matching process with the
  lowest numeric `priority` (`0` is highest), and returns the lowest matching
  `versionNumber` for that process. If two or more processes tie at the same
  lowest priority and both match, selection rejects with an explicit `AppError(409,
  "Ambiguous recovery process configuration...")`. If no process/version matches,
  the billing import fails with an explicit `AppError(500, "No recovery process
  version matches...")`.
- On new créance creation, `relanceStepIndex` is set to `0` (first step) and
  `relanceStepUpdatedAt` is set to the current timestamp so the first step's
  duration begins immediately.
- `modules/relance-scheduler/relance-scheduler.service.ts` is fully
  process-version-driven: it loads each créance's persisted version and ordered
  steps, checks whether the step's duration has elapsed from
  `relanceStepUpdatedAt`, executes the current step via `RecoveryStepExecutor`,
  and advances only when the executor returns `allowAdvance: true`. A denied
  advance keeps the current index and restarts its retry duration from the attempt.
  Successful final-step execution sets `relanceStepIndex` to `steps.length`, which
  is the stable completed-process sentinel and prevents repeat execution.
- `modules/relance-scheduler/relance-duration.ts` centralizes duration arithmetic
  for `DAY` (with a clear extension point for future units).
- `modules/recovery-processes/recovery-step-executor.ts` is the action
  boundary. `PLACEHOLDER` returns a deterministic "would have sent" result and
  allows advancement. Real providers can be added as explicit cases.
- Concurrency: each créance is handled inside `AppDataSource.transaction` with
  `pessimistic_write` lock; a second worker that reaches the same row will read
  the already-advanced `relanceStepIndex`/`relanceStepUpdatedAt` and do nothing.
- Excluded statuses are respected via `RELANCE_EXCLUDED_STATUSES` (PAID,
  UNRECOVERED, WRITTEN_OFF, DISPUTED, LEGAL). Terminal statuses are never
  re-opened by the scheduler.
- Process deactivation now rejects `status: INACTIVE` when any version is still
  referenced by an active créance.
- No scheduler decision uses `relanceTrackId`, A/B/C/D, or track thresholds.

- `RecoveryStepExecutor` dispatches `PLACEHOLDER`, `SMS`, `EMAIL`, and `REMINDER_CALL`
  actions through provider interfaces. The default SMS/email/call providers fail closed until concrete
  integrations are configured; no vendor SDK or credentials are present.
- Every due execution attempt is persisted in `recovery_step_executions` with the
  créance, pinned version, step, action type, result, provider reference, and a
  deterministic provider idempotency key. Row locking prevents concurrent state
  advancement, but exactly-once external delivery still depends on a future provider
  honoring that idempotency key.
- `npm run recovery:seed-legacy-processes` is a development-only, idempotent configuration
  script that recreates legacy Track A/B/C/D as four ACTIVE dynamic processes and
  deactivates unreferenced temporary processes. It snapshots protected créance and
  execution state and never assigns a créance or runs the scheduler. Legacy cumulative
  day thresholds are converted to relative step durations for the dynamic scheduler.
- `npm run recovery:classification:dry-run` prints per-créance read-only classification.
  `npm run recovery:classification:analysis` prints aggregate NO_MATCH distributions;
  pass a hypothetical-process JSON file path to simulate coverage. Both commands are
  development-only and verify that créance recovery state and execution counts do not change.
