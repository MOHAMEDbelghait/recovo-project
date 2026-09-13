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
- `relanceTrackId` still appears on some API/list projections as a read-only,
  derived compatibility label (mapped from default version IDs via
  `versionIdToTrackId` in `constants/defaultRecoveryProcess.ts`).
- Old endpoints (`GET /relance-tracks`, `POST /relance-scheduler/run`) remain as
  compatibility/execution layers over Recovery Process versions.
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

## Recovery execution lifecycle

- New créances get a matching `RecoveryProcessVersion` from `selectRecoveryProcessVersion`.
  The selector reads all `ACTIVE` processes, picks the process with the highest
  `priority` that has a matching version, and returns the lowest matching
  `versionNumber` for that process. If two or more processes tie at the same
  highest priority and both match, selection rejects with an explicit `AppError(409,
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
  and advances to the next step. At the final step it executes but does not
  increment beyond `steps.length - 1`.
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

Scheduler execution, action providers, billing/payment behavior, and
`relanceTrackId` logic were not modified.
