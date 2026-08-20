import type { CreanceStatus } from "../entities/Creance.js";

/**
 * ⚠️ ASSUMPTION — NOT A CONFIRMED BUSINESS RULE. ⚠️
 *
 * An account's own "status" is not a stored field (consistent with how
 * `computedTotal` is never stored either) — it is derived from its créances'
 * statuses when more than one créance exists under an account. This constant
 * defines the priority order: the highest-attention status present among an
 * account's créances wins (lowest rank = highest attention).
 *
 * Proposed priority (highest attention first):
 *   LEGAL > DISPUTED > IN_PROGRESS > PROMISED > PENDING > UNRECOVERED > WRITTEN_OFF > PAID
 *
 * To reorder later if this priority is wrong, just reorder this single array —
 * every consumer reads from here, no scattered if/else logic to hunt down
 * (rule 32).
 *
 * This needs real confirmation before being trusted anywhere important. Flag
 * it back to the requester rather than treating it as settled.
 *
 * The array must cover every value of `CREANCE_STATUS` — a status missing
 * from here would be silently ignored by `computeAccountRollupStatus`.
 */
export const ACCOUNT_ROLLUP_STATUS_PRIORITY: readonly CreanceStatus[] = [
  "LEGAL",
  "DISPUTED",
  "IN_PROGRESS",
  "PROMISED",
  "PENDING",
  "UNRECOVERED",
  "WRITTEN_OFF",
  "PAID",
] as const;

const rollupRank = new Map<CreanceStatus, number>(
  ACCOUNT_ROLLUP_STATUS_PRIORITY.map((status, idx) => [status, idx]),
);

/**
 * Returns the rollup status for an account given the statuses of its créances.
 * The highest-attention status present wins (lowest rank number = highest
 * attention). Returns `null` only when the créances list is empty — which in
 * practice never happens for an account that exists (every account has at
 * least one créance by construction), but is handled defensively so an empty
 * account doesn't surface a misleading default status.
 */
export const computeAccountRollupStatus = (
  creanceStatuses: readonly CreanceStatus[],
): CreanceStatus | null => {
  let best: CreanceStatus | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  for (const status of creanceStatuses) {
    const rank = rollupRank.get(status);
    if (rank === undefined) continue;
    if (rank < bestRank) {
      bestRank = rank;
      best = status;
    }
  }
  return best;
};
