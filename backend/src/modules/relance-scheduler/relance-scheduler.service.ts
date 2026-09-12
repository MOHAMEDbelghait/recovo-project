import { Not, In } from "typeorm";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { RELANCE_EXCLUDED_STATUSES, ActorType, RELANCE_ACTION_LABELS } from "../../constants/relance.js";
import type { RelanceActionLabel, RelanceTrackStep } from "../../constants/relance.js";
import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { Creance } from "../../entities/Creance.js";
import { NotificationType } from "../../entities/Notification.js";
import { User, UserRole } from "../../entities/User.js";
import {
  createNotification,
  buildRelanceStepNotification,
  NotificationsService,
} from "../notifications/notifications.service.js";
import { PaymentsService } from "../payments/payments.service.js";
import { audit } from "../../utils/auditLogger.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { logger } from "../../utils/logger.js";
import { computeTargetStep, daysSince } from "./relance-scheduler.helpers.js";
import type {
  RelanceActor,
  RelanceAuditPayload,
  RelanceRunSummary,
  RelanceTrackBreakdown,
} from "./relance-scheduler.types.js";

const DEFAULT_PROCESS_NAME = "Default Recovery";

const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

interface VersionRuntime {
  versionId: string;
  trackLetter: string;
  steps: RelanceTrackStep[];
}

const isValidActionLabel = (value: string): value is RelanceActionLabel =>
  RELANCE_ACTION_LABELS.includes(value as RelanceActionLabel);

const isValidActor = (value: string): value is ActorType =>
  Object.values(ActorType).includes(value as ActorType);

const buildVersionRuntime = async (): Promise<Map<string, VersionRuntime>> => {
  const process = await AppDataSource.getRepository(RecoveryProcess).findOne({
    where: { name: DEFAULT_PROCESS_NAME, status: RecoveryProcessStatus.ACTIVE },
    relations: { versions: { steps: true } },
  });

  const runtime = new Map<string, VersionRuntime>();
  if (!process) {
    logger.warn("Relance scheduler: default recovery process not found");
    return runtime;
  }

  const sortedVersions = [...process.versions].sort((a, b) => a.versionNumber - b.versionNumber);
  for (const [idx, version] of sortedVersions.entries()) {
    const trackLetter = String.fromCharCode(65 + idx); // A, B, C, D
    const steps = version.steps
      .sort((a, b) => a.stepIndex - b.stepIndex)
      .map((step): RelanceTrackStep => {
        const config = step.actionConfig ? (JSON.parse(step.actionConfig) as Record<string, unknown>) : {};
        const actionLabel =
          typeof config.legacyActionLabel === "string" && isValidActionLabel(config.legacyActionLabel)
            ? config.legacyActionLabel
            : "COLLECT_DATA_DES";
        const actor =
          typeof config.legacyActor === "string" && isValidActor(config.legacyActor)
            ? config.legacyActor
            : ActorType.BDC;
        return {
          stepIndex: step.stepIndex,
          daysSinceCreation: step.durationValue,
          actionLabel,
          actor,
        };
      });

    runtime.set(version.id, { versionId: version.id, trackLetter, steps });
  }

  return runtime;
};

const notifyRelanceAdvance = async (
  creance: Pick<Creance, "id" | "assignedUserId" | "account">,
  toStepIndex: number,
  actionLabel: string,
): Promise<void> => {
  const isUnassigned = creance.assignedUserId === null;
  const { type, title, message } = buildRelanceStepNotification(
    creance.account.custcode,
    toStepIndex,
    actionLabel,
    isUnassigned,
  );

  if (isUnassigned) {
    const admins = await userRepo().find({
      where: { role: UserRole.ADMIN, isActive: true },
      select: { id: true },
    });
    for (const admin of admins) {
      createNotification(admin.id, type, title, message, creance.id).catch(() => {});
    }
  } else {
    createNotification(creance.assignedUserId!, type, title, message, creance.id).catch(() => {});
  }
};

type AdvancedAction = { creanceId: string; actionLabel: RelanceActionLabel; actor: ActorType };

/**
 * A collector cares about what action is due, not which track produced it —
 * some action labels (e.g. REMINDER_LETTER) appear on multiple tracks with a
 * DIFFERENT actor (ANEP on A/B, ALGERIE_POSTE on C/D), so the group key is
 * the (actionLabel, actor) pair, never actionLabel alone. Two créances only
 * share a bucket when BOTH match — this is what merges the Track A/Track B
 * REMINDER_MAIL_CALL/BDC créances into one group while keeping the two
 * different REMINDER_LETTER actors apart.
 */
const sendDailyDigests = async (
  advancedByUser: Map<string, AdvancedAction[]>,
): Promise<void> => {
  for (const [userId, actions] of advancedByUser) {
    const total = actions.length;
    const byAction = new Map<string, { actionLabel: RelanceActionLabel; actor: ActorType; count: number }>();
    for (const { actionLabel, actor } of actions) {
      const key = `${actionLabel}|${actor}`;
      const existing = byAction.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        byAction.set(key, { actionLabel, actor, count: 1 });
      }
    }

    const breakdown = [...byAction.values()]
      .map(({ actionLabel, actor, count }) => `${count} need ${actionLabel} (${actor})`)
      .join(", ");

    const message = `${total} créance(s) need action today — ${breakdown}`;

    createNotification(
      userId,
      NotificationType.DAILY_ACTION_DIGEST,
      "Daily action digest",
      message,
      null,
      actions.map(({ creanceId }) => creanceId),
    ).catch(() => {});
  }
};

const emptyTrackBreakdown = (): RelanceTrackBreakdown => ({
  A: { checked: 0, advanced: 0 },
  B: { checked: 0, advanced: 0 },
  C: { checked: 0, advanced: 0 },
  D: { checked: 0, advanced: 0 },
});

/**
 * Advances relanceStepIndex on every active créance whose age has crossed a
 * threshold in its persisted recoveryProcessVersion. Track identity is assigned
 * once when the case is created and is never recalculated by the scheduler.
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
  const versionRuntime = await buildVersionRuntime();

  // No point staging reminders on a resolved/escalated case. Account is
  // joined only for custcode in notifications and per-row error logs.
  const creances = await creanceRepo().find({
    where: { status: Not(In([...RELANCE_EXCLUDED_STATUSES])) },
    relations: { account: { client: true } },
    select: {
      id: true,
      status: true,
      assignedUserId: true,
      originalAmount: true,
      recoveryProcessVersionId: true,
      relanceStepIndex: true,
      createdAt: true,
      account: {
        id: true,
        custcode: true,
        client: {
          id: true,
          type: true,
          lastName: true,
          firstName: true,
          organizationName: true,
          contactName: true,
          nameField1: true,
          nameField2: true,
        },
      },
    },
  });

  const summary: RelanceRunSummary = {
    checked: creances.length,
    advanced: 0,
    failed: 0,
    byTrack: emptyTrackBreakdown(),
  };

  const advancedByUser = new Map<string, AdvancedAction[]>();

  for (const creance of creances) {
    try {
      const runtime = versionRuntime.get(creance.recoveryProcessVersionId);
      if (!runtime) {
        logger.warn("Relance scheduler: créance references unknown recovery process version", {
          creanceId: creance.id,
          recoveryProcessVersionId: creance.recoveryProcessVersionId,
        });
        summary.failed += 1;
        continue;
      }

      const track = `TRACK_${runtime.trackLetter}`;
      const letter = runtime.trackLetter as RelanceTrackBreakdown extends Record<infer K, unknown> ? K : never;
      summary.byTrack[letter].checked += 1;

      const days = daysSince(creance.createdAt, now);
      const target = computeTargetStep(runtime.steps, days);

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

      // Fire-and-forget notification (rule 16). Failure must never break the
      // actual step advance or affect the run's summary counts.
      notifyRelanceAdvance(creance, toStepIndex, target.actionLabel).catch((err) => {
        logger.warn("Relance scheduler: notification creation failed", {
          creanceId: creance.id,
          reason: err instanceof Error ? err.message : String(err),
        });
      });

      summary.advanced += 1;
      summary.byTrack[letter as RelanceTrackBreakdown extends Record<infer K, unknown> ? K : never].advanced += 1;

      if (creance.assignedUserId !== null) {
        const userActions = advancedByUser.get(creance.assignedUserId) ?? [];
        userActions.push({ creanceId: creance.id, actionLabel: target.actionLabel, actor: target.actor });
        advancedByUser.set(creance.assignedUserId, userActions);
      }
    } catch (err) {
      summary.failed += 1;
      logger.warn("Relance scheduler: créance skipped after an error", {
        creanceId: creance.id,
        custcode: creance.account?.custcode ?? null,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Payment-coverage pass: if an active créance's payment total now covers
  // (or exceeds) its original amount, notify the assigned user or admins to
  // review and mark it as PAID. This is idempotent — only one notification
  // per créance is ever created.
  const activeCreanceIds = creances.map((creance) => creance.id);
  if (activeCreanceIds.length > 0) {
    const paidByCreance = await PaymentsService.confirmedTotalsForCreanceIds(activeCreanceIds);
    for (const creance of creances) {
      const paidTotal = paidByCreance.get(creance.id) ?? new Decimal(0);
      if (creance.originalAmount.minus(paidTotal).gt(0)) {
        continue;
      }

      NotificationsService.notifyPaymentLikely({
        creanceId: creance.id,
        assignedUserId: creance.assignedUserId,
        custcode: creance.account.custcode,
        clientDisplayName: resolveClientDisplayName(creance.account.client),
        oldAmount: creance.originalAmount,
      }).catch((err) => {
        logger.warn("Relance scheduler: payment-likely notification failed", {
          creanceId: creance.id,
          reason: err instanceof Error ? err.message : String(err),
        });
      });
    }
  }

  // Aggregate digest: one notification per user whose assigned créances
  // advanced this run. Unassigned créances were already handled per-créance
  // above, so they are not folded into any admin digest.
  if (advancedByUser.size > 0) {
    sendDailyDigests(advancedByUser).catch((err) => {
      logger.warn("Relance scheduler: daily digest creation failed", {
        reason: err instanceof Error ? err.message : String(err),
      });
    });
  }

  return summary;
};

export const RelanceSchedulerService = {
  runRelanceCheck,
};
