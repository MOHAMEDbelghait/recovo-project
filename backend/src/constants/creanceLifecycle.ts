import type { CreanceStatus } from "../entities/Creance.js";

/**
 * Single source of truth for the active/terminal classification of créance
 * statuses (rule 32 — defined once, never duplicated across files).
 *
 * **Terminal** — the créance's lifecycle is definitively over. The recovery
 * case has been resolved (by payment, write-off, or exhaustion). Terminal
 * history does not itself authorize a new recovery case; billing import uses
 * the Account lifecycle status for that decision.
 *
 * **Active** — the créance represents an ongoing, open recovery case. At
 * most one active créance may exist per account at any given time.
 *
 * Classification rationale:
 *   PENDING      — awaiting first collection action → active
 *   IN_PROGRESS  — under active collection → active
 *   PROMISED     — payment promise logged, still tracking → active
 *   DISPUTED     — customer dispute in progress, needs resolution → active
 *   LEGAL        — legal proceedings underway, still pursued → active
 *   PAID         — fully paid, case closed → terminal
 *   UNRECOVERED  — collection exhausted, nothing recovered → terminal
 *   WRITTEN_OFF  — deliberately abandoned with a recorded reason → terminal
 *
 * Note: DISPUTED and LEGAL are excluded from relance scheduling (see
 * RELANCE_EXCLUDED_STATUSES in relance.ts), but they are NOT terminal —
 * the case is still open and may resolve to any outcome.
 */

export const TERMINAL_CREANCE_STATUSES: readonly CreanceStatus[] = [
  "PAID",
  "UNRECOVERED",
  "WRITTEN_OFF",
] as const;

export const ACTIVE_CREANCE_STATUSES: readonly CreanceStatus[] = [
  "PENDING",
  "IN_PROGRESS",
  "PROMISED",
  "DISPUTED",
  "LEGAL",
] as const;

const terminalSet = new Set<CreanceStatus>(TERMINAL_CREANCE_STATUSES);
const activeSet = new Set<CreanceStatus>(ACTIVE_CREANCE_STATUSES);

/** Returns true when the status represents a definitively closed case. */
export const isTerminalCreanceStatus = (status: CreanceStatus): boolean =>
  terminalSet.has(status);

/** Returns true when the status represents an ongoing, open recovery case. */
export const isActiveCreanceStatus = (status: CreanceStatus): boolean =>
  activeSet.has(status);

/**
 * Single source of truth for the créance status state machine (rule 32).
 *
 * Each key is the current persisted status; the value is the exhaustive list
 * of statuses that may be reached from it via the generic PATCH
 * /creances/{id} status endpoint.
 *
 * Design rules encoded here:
 *   - Terminal statuses (PAID, UNRECOVERED, WRITTEN_OFF) have NO outgoing
 *     transitions. They are permanently closed through normal updates — a
 *     future reopen feature would need its own endpoint, reason, and audit.
 *   - PENDING is NOT a valid destination from any status. It is set only at
 *     créance creation time by the billing import.
 *   - PROMISED is NOT a valid destination via PATCH. It is reached only
 *     through the interaction side-effect (PENDING/IN_PROGRESS + promisedAmount
 *     + promisedDate). PATCH /creances/{id} with status=PROMISED is rejected
 *     with 400 by the service.
 *   - Active → active transitions that resume collection (DISPUTED →
 *     IN_PROGRESS, LEGAL → IN_PROGRESS, PROMISED → IN_PROGRESS) are allowed.
 *   - Active → terminal transitions are allowed (PAID, UNRECOVERED,
 *     WRITTEN_OFF with a required writeOffReason).
 */
export const ALLOWED_CREANCE_TRANSITIONS: Readonly<
  Record<CreanceStatus, readonly CreanceStatus[]>
> = {
  PENDING: ["IN_PROGRESS", "DISPUTED", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  IN_PROGRESS: ["DISPUTED", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  PROMISED: ["IN_PROGRESS", "DISPUTED", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  DISPUTED: ["IN_PROGRESS", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  LEGAL: ["IN_PROGRESS", "DISPUTED", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  PAID: [],
  UNRECOVERED: [],
  WRITTEN_OFF: [],
} as const;

/**
 * Returns true when the requested status transition is permitted by the
 * state machine. The caller must supply the CURRENT persisted status — Zod
 * cannot validate transitions because it has no access to the loaded entity.
 */
export const isAllowedCreanceTransition = (
  from: CreanceStatus,
  to: CreanceStatus,
): boolean => ALLOWED_CREANCE_TRANSITIONS[from].includes(to);
