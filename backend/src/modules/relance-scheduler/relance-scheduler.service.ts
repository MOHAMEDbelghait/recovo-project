import { Not, In } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import {
  RELANCE_EXCLUDED_STATUSES,
  RELANCE_STAGES,
} from "../../constants/relance.js";
import { Creance } from "../../entities/Creance.js";
import { audit } from "../../utils/auditLogger.js";
import { logger } from "../../utils/logger.js";
import { computeTargetStage } from "./relance-scheduler.helpers.js";
import type {
  RelanceActor,
  RelanceAuditPayload,
  RelanceRunSummary,
  RelanceStageBreakdown,
} from "./relance-scheduler.types.js";

const creanceRepo = () => AppDataSource.getRepository(Creance);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const daysSince = (createdAt: Date, now: Date): number =>
  Math.floor((now.getTime() - createdAt.getTime()) / MS_PER_DAY);

const emptyBreakdown = (): RelanceStageBreakdown => {
  const breakdown: RelanceStageBreakdown = {};
  for (const stage of RELANCE_STAGES) {
    breakdown[String(stage.stage)] = 0;
  }
  return breakdown;
};

/**
 * Advances relanceStage on every active créance whose age has crossed a
 * stage threshold it hasn't reached yet.
 *
 * Idempotent (rule 17): a créance already at or past the highest crossed
 * threshold on a second run is not re-advanced and not re-logged — only
 * genuine forward movement writes anything.
 *
 * Bulk operation (rule 15 bulk-import exception): each créance is handled
 * independently so one failure doesn't abort the whole run; failures are
 * counted and logged, mirroring the billing-import pattern.
 *
 * The audit entry IS the "send" step for now — its payload explicitly says
 * "would have sent via {channel}" so the audit trail is unambiguous that
 * nothing was actually transmitted. No SMS/email/voice provider is wired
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
  // custcode lives on the joined Account now (not a direct Creance column),
  // so it's loaded via the account relation for the per-row log payload below.
  const creances = await creanceRepo().find({
    where: { status: Not(In([...RELANCE_EXCLUDED_STATUSES])) },
    relations: { account: true },
    select: {
      id: true,
      status: true,
      relanceStage: true,
      createdAt: true,
      account: { id: true, custcode: true },
    },
  });

  const summary: RelanceRunSummary = {
    checked: creances.length,
    advanced: 0,
    failed: 0,
    byStage: emptyBreakdown(),
  };

  for (const creance of creances) {
    try {
      const days = daysSince(creance.createdAt, now);
      const target = computeTargetStage(days);

      // No threshold crossed yet, or already at/past the highest crossed
      // stage — idempotent no-op (rule 17).
      if (!target || target.stage <= creance.relanceStage) {
        continue;
      }

      const fromStage = creance.relanceStage;
      const toStage = target.stage;
      const nowStamp = now;

      // Single-row update — relanceStageUpdatedAt is set here and only here
      // (a no-op run never touches it, unlike @UpdateDateColumn).
      await creanceRepo().update(
        { id: creance.id },
        { relanceStage: toStage, relanceStageUpdatedAt: nowStamp },
      );

      const payload: RelanceAuditPayload = {
        fromStage,
        toStage,
        channel: target.channel,
        daysSinceCreation: days,
        message: `would have sent via ${target.channel} (stage ${toStage}) — no provider wired up, nothing transmitted`,
      };

      // Fire-and-forget audit (rules 16/18). The audit entry IS the
      // "send" step for now.
      audit({
        userId: actor.userId,
        username: actor.username,
        action: AUDIT_ACTIONS.RELANCE_STAGE_ADVANCED,
        entity: "CREANCE",
        entityId: creance.id,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
        payload,
      }).catch(() => {});

      summary.advanced += 1;
      summary.byStage[String(toStage)] += 1;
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
