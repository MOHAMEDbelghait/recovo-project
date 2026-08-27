import type { CreanceStatus } from "../entities/Creance.js";

/**
 * Single source of truth for the active/terminal classification of créance
 * statuses (rule 32 — defined once, never duplicated across files).
 *
 * **Terminal** — the créance's lifecycle is definitively over. The recovery
 * case has been resolved (by payment, write-off, or exhaustion). A new
 * créance may be created for the same account once the previous one reaches
 * one of these statuses.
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
