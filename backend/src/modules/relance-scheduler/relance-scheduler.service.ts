import { In, Not } from "typeorm";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { RELANCE_EXCLUDED_STATUSES } from "../../constants/relance.js";
import type { RelanceActionLabel, ActorType } from "../../constants/relance.js";
import type { RecoveryActionType, RecoveryDurationUnit } from "../../constants/recoveryProcess.js";
import { RecoveryProcessVersion } from "../../entities/RecoveryProcessVersion.js";
import { Creance } from "../../entities/Creance.js";
import { RecoveryStepExecution } from "../../entities/RecoveryStepExecution.js";
import { User, UserRole } from "../../entities/User.js";
import { NotificationType } from "../../entities/Notification.js";
import { RecoveryStepExecutor } from "../recovery-processes/recovery-step-executor.js";
import { hasDurationElapsed } from "./relance-duration.js";
import { resolveRecoveryStepTransition } from "./relance-step-transition.js";
import {
  createNotification,
  buildRelanceStepNotification,
  NotificationsService,
} from "../notifications/notifications.service.js";
import { PaymentsService } from "../payments/payments.service.js";
import { audit } from "../../utils/auditLogger.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { logger } from "../../utils/logger.js";
import type {
  RelanceActor,
  RelanceAuditPayload,
  RelanceRunSummary,
  RelanceVersionCounts,
} from "./relance-scheduler.types.js";

const versionRepo = () => AppDataSource.getRepository(RecoveryProcessVersion);
const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

interface LoadedVersion {
  versionId: string;
  processName: string;
  versionNumber: number;
  steps: LoadedStep[];
}

interface LoadedStep {
  id: string;
  stepIndex: number;
  durationValue: number;
  durationUnit: RecoveryDurationUnit;
  actionConfig: string | null;
  actionType: RecoveryActionType;
}

const buildVersionCache = async (): Promise<Map<string, LoadedVersion>> => {
  const versions = await versionRepo().find({
    relations: { steps: true, recoveryProcess: true },
    select: {
      id: true,
      versionNumber: true,
      recoveryProcess: { id: true, name: true },
    },
    order: { steps: { stepIndex: "ASC" } },
  });

  const cache = new Map<string, LoadedVersion>();
  for (const version of versions) {
    const steps = version.steps
      .map((step): LoadedStep => ({
        id: step.id,
        stepIndex: step.stepIndex,
        durationValue: step.durationValue,
        durationUnit: step.durationUnit,
        actionConfig: step.actionConfig,
        actionType: step.actionType as RecoveryActionType,
      }))
      .sort((a, b) => a.stepIndex - b.stepIndex);

    cache.set(version.id, {
      versionId: version.id,
      processName: version.recoveryProcess?.name ?? "Unknown process",
      versionNumber: version.versionNumber ?? 0,
      steps,
    });
  }
  return cache;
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

const sendDailyDigests = async (advancedByUser: Map<string, AdvancedAction[]>): Promise<void> => {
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

const emptySummary = (): RelanceRunSummary => ({
  checked: 0,
  advanced: 0,
  failed: 0,
  byVersion: {},
});

const touchVersionCounts = (summary: RelanceRunSummary, version: LoadedVersion): RelanceVersionCounts => {
  const existing = summary.byVersion[version.versionId];
  if (existing) return existing;
  const next: RelanceVersionCounts = {
    checked: 0,
    advanced: 0,
    processName: version.processName,
    versionNumber: version.versionNumber,
  };
  summary.byVersion[version.versionId] = next;
  return next;
};

/**
 * Advances recovery steps for eligible active créances.
 *
 * The scheduler is now fully process-version-driven:
 *   - It loads each créance's persisted RecoveryProcessVersion and ordered steps.
 *   - Progression is based on step durations since relanceStepUpdatedAt, not on
 *     hardcoded A/B/C/D tracks or days since créance creation.
 *   - Each eligible créance is handled inside a transaction that locks the row,
 *     so two concurrent workers cannot advance the same step twice.
 *   - The actual action execution is delegated to RecoveryStepExecutor.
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
  const versionCache = await buildVersionCache();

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
      relanceStepUpdatedAt: true,
      createdAt: true,
      account: {
        id: true,
        custcode: true,
        phone: true,
        client: {
          id: true,
          type: true,
          email: true,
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

  const summary = emptySummary();
  const advancedByUser = new Map<string, AdvancedAction[]>();

  for (const creance of creances) {
    try {
      const version = versionCache.get(creance.recoveryProcessVersionId);
      if (!version) {
        logger.warn("Relance scheduler: créance references unknown recovery process version", {
          creanceId: creance.id,
          recoveryProcessVersionId: creance.recoveryProcessVersionId,
        });
        summary.failed += 1;
        continue;
      }

      const counts = touchVersionCounts(summary, version);
      counts.checked += 1;
      summary.checked += 1;

      const result = await AppDataSource.transaction(async (manager) => {
        const freshCreance = await manager
          .getRepository(Creance)
          .findOne({
            where: { id: creance.id },
            select: { id: true, status: true, relanceStepIndex: true, relanceStepUpdatedAt: true, createdAt: true },
          });

        if (!freshCreance) {
          throw new Error("Créance not found while resolving recovery step");
        }

        // Another worker may have advanced this créance while we were loading the batch.
        if (
          freshCreance.relanceStepIndex !== creance.relanceStepIndex ||
          freshCreance.relanceStepUpdatedAt?.getTime() !== creance.relanceStepUpdatedAt?.getTime() ||
          RELANCE_EXCLUDED_STATUSES.includes(freshCreance.status as never)
        ) {
          // State has changed under us; this run is stale for this créance.
          return { advanced: false };
        }

        const currentStepIndex = freshCreance.relanceStepIndex ?? 0;
        const currentStep = version.steps[currentStepIndex];
        if (!currentStep) {
          // An index equal to steps.length is the stable completed-process sentinel.
          // Other out-of-bounds values may be legacy data; neither should be touched.
          return { advanced: false };
        }

        const stepStart = freshCreance.relanceStepUpdatedAt ?? freshCreance.createdAt;
        if (!hasDurationElapsed(stepStart, currentStep.durationValue, currentStep.durationUnit, now)) {
          return { advanced: false };
        }

        const idempotencyKey = `${creance.id}:${version.versionId}:${currentStep.id}:${stepStart.toISOString()}`;
        const executorResult = await RecoveryStepExecutor.execute({
          creance,
          step: currentStep,
          versionId: version.versionId,
          now,
          idempotencyKey,
        });
        const execution = manager.getRepository(RecoveryStepExecution).create({
          creanceId: creance.id,
          recoveryProcessVersionId: version.versionId,
          recoveryProcessStepId: currentStep.id,
          stepIndex: currentStepIndex,
          actionType: currentStep.actionType,
          success: executorResult.success,
          allowAdvance: executorResult.allowAdvance,
          message: executorResult.message.slice(0, 2000),
          externalReference: executorResult.externalReference?.slice(0, 255) ?? null,
          idempotencyKey,
          attemptedAt: now,
        });
        await manager.getRepository(RecoveryStepExecution).save(execution);

        const transition = resolveRecoveryStepTransition(
          currentStepIndex,
          version.steps.length,
          executorResult.allowAdvance,
          now,
        );
        await manager.getRepository(Creance).update(
          { id: creance.id },
          {
            relanceStepIndex: transition.relanceStepIndex,
            relanceStepUpdatedAt: transition.relanceStepUpdatedAt,
          },
        );

        if (!transition.advanced) {
          logger.warn("Relance scheduler: recovery action did not permit advancement", {
            creanceId: creance.id,
            recoveryProcessVersionId: version.versionId,
            stepIndex: currentStepIndex,
            message: executorResult.message,
          });
          return { advanced: false };
        }

        const nextStepIndex = transition.relanceStepIndex;

        const payload: RelanceAuditPayload = {
          versionId: version.versionId,
          fromStepIndex: currentStepIndex,
          toStepIndex: nextStepIndex,
          actionLabel: (executorResult.actionLabel ?? "PLACEHOLDER") as RelanceActionLabel,
          actor: (executorResult.actor ?? "BDC") as ActorType,
          daysSinceCreation: Math.floor(
            (now.getTime() - freshCreance.createdAt.getTime()) / (24 * 60 * 60 * 1000),
          ),
          message: executorResult.message,
        };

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

        return {
          advanced: true,
          toStepIndex: nextStepIndex,
          actionLabel: payload.actionLabel,
          actor: payload.actor,
        };
      });

      if (result.advanced) {
        summary.advanced += 1;
        counts.advanced += 1;

        if (result.toStepIndex !== undefined && result.actionLabel !== undefined) {
          notifyRelanceAdvance(creance, result.toStepIndex, result.actionLabel).catch((err) => {
            logger.warn("Relance scheduler: notification creation failed", {
              creanceId: creance.id,
              reason: err instanceof Error ? err.message : String(err),
            });
          });

          if (creance.assignedUserId !== null) {
            const userActions = advancedByUser.get(creance.assignedUserId) ?? [];
            userActions.push({
              creanceId: creance.id,
              actionLabel: result.actionLabel,
              actor: result.actor!,
            });
            advancedByUser.set(creance.assignedUserId, userActions);
          }
        }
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
