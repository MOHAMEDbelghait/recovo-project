import { Not, In } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { RELANCE_EXCLUDED_STATUSES, selectTrack } from "../../constants/relance.js";
import { Creance } from "../../entities/Creance.js";
import { audit } from "../../utils/auditLogger.js";
import { logger } from "../../utils/logger.js";
import { computeTargetStep, TRACK_ID_TO_LETTER } from "./relance-scheduler.helpers.js";
import type {
  RelanceActor,
  RelanceAuditPayload,
  RelanceRunSummary,
  RelanceTrackBreakdown,
} from "./relance-scheduler.types.js";

const creanceRepo = () => AppDataSource.getRepository(Creance);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const daysSince = (createdAt: Date, now: Date): number =>
  Math.floor((now.getTime() - createdAt.getTime()) / MS_PER_DAY);

const emptyTrackBreakdown = (): RelanceTrackBreakdown => ({
  A: { checked: 0, advanced: 0 },
  B: { checked: 0, advanced: 0 },
  C: { checked: 0, advanced: 0 },
  D: { checked: 0, advanced: 0 },
});

/**
 * Advances relanceStepIndex on every active créance whose age has crossed a
 * threshold, within whichever track currently applies to it, that it hasn't
 * reached yet.
 *
 * Track is resolved fresh per créance on every run (selectTrack from amount +
 * Account.phone — never cached, see constants/relance.ts). If a créance's
 * track has changed since its last check, its prior relanceStepIndex is not
 * translated or preserved — it's simply compared against the NEW track's
 * steps using the same "advance only if greater" rule. No cross-track
 * continuity logic is built (a deliberate simplification, see Creance.ts).
 *
 * Idempotent (rule 17): a créance already at or past the highest crossed
 * step on a second run is not re-advanced and not re-logged — only genuine
 * forward movement writes anything.
 *
 * Bulk operation (rule 15 bulk-import exception): each créance is handled
 * independently so one failure doesn't abort the whole run; failures are
 * counted and logged, mirroring the billing-import pattern.
 *
 * The audit entry IS the "send" step for now — its payload explicitly says
 * "would have sent via {actor}" so the audit trail is unambiguous that
 * nothing was actually transmitted. No SMS/email/letter provider is wired
 * up in this pass.
 */
export const runRelanceCheck = async (
  actor: RelanceActor = {
    userId: null,
    username: null,
    ipAddress: null,
    userAgent: null,
  },
  now: Date = new Date(),
): Promise<RelanceRunSummary> => {
  // No point staging reminders on a resolved/escalated case.
  // Account is joined (not queried per créance, rule 11) since both the
  // track resolution (phone) and the per-row error log (custcode) need it.
  const creances = await creanceRepo().find({
    where: { status: Not(In([...RELANCE_EXCLUDED_STATUSES])) },
    relations: { account: true },
    select: {
      id: true,
      status: true,
      amount: true,
      relanceStepIndex: true,
      createdAt: true,
      account: { id: true, custcode: true, phone: true },
    },
  });

  const summary: RelanceRunSummary = {
    checked: creances.length,
    advanced: 0,
    failed: 0,
    byTrack: emptyTrackBreakdown(),
  };

  for (const creance of creances) {
    try {
      const track = selectTrack(creance.amount, Boolean(creance.account.phone));
      const letter = TRACK_ID_TO_LETTER[track];
      summary.byTrack[letter].checked += 1;

      const days = daysSince(creance.createdAt, now);
      const target = computeTargetStep(track, days);

      // No threshold crossed yet, or already at/past the highest crossed
      // step on this track — idempotent no-op (rule 17).
      if (!target || target.stepIndex <= creance.relanceStepIndex) {
        continue;
      }

      const fromStepIndex = creance.relanceStepIndex;
      const toStepIndex = target.stepIndex;
      const nowStamp = now;

      // Single-row update — relanceStepUpdatedAt is set here and only here
      // (a no-op run never touches it, unlike @UpdateDateColumn).
      await creanceRepo().update(
        { id: creance.id },
        { relanceStepIndex: toStepIndex, relanceStepUpdatedAt: nowStamp },
      );

      const payload: RelanceAuditPayload = {
        track,
        fromStepIndex,
        toStepIndex,
        actionLabel: target.actionLabel,
        actor: target.actor,
        daysSinceCreation: days,
        message: `would have sent via ${target.actor} (${target.actionLabel}, track ${track}, step ${toStepIndex}) — no provider wired up, nothing transmitted`,
      };

      // Fire-and-forget audit (rules 16/18). The audit entry IS the
      // "send" step for now.
      audit({
        userId: actor.userId,
        username: actor.username,
        action: AUDIT_ACTIONS.RELANCE_STEP_ADVANCED,
        entity: "CREANCE",
        entityId: creance.id,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
        payload,
      }).catch(() => {});

      summary.advanced += 1;
      summary.byTrack[letter].advanced += 1;
    } catch (err) {
      summary.failed += 1;
      logger.warn("Relance scheduler: créance skipped after an error", {
        creanceId: creance.id,
        custcode: creance.account?.custcode ?? null,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return summary;
};

export const RelanceSchedulerService = {
  runRelanceCheck,
};
