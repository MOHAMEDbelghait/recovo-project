import { Not, In } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { RELANCE_EXCLUDED_STATUSES, selectTrack } from "../../constants/relance.js";
import type { ActorType, RelanceActionLabel } from "../../constants/relance.js";
import { Creance } from "../../entities/Creance.js";
import { NotificationType } from "../../entities/Notification.js";
import { User, UserRole } from "../../entities/User.js";
import { createNotification, buildRelanceStepNotification } from "../notifications/notifications.service.js";
import { audit } from "../../utils/auditLogger.js";
import { logger } from "../../utils/logger.js";
import { computeTargetStep, daysSince, TRACK_ID_TO_LETTER } from "./relance-scheduler.helpers.js";
import type {
  RelanceActor,
  RelanceAuditPayload,
  RelanceRunSummary,
  RelanceTrackBreakdown,
} from "./relance-scheduler.types.js";

const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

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

type AdvancedAction = { actionLabel: RelanceActionLabel; actor: ActorType };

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
      assignedUserId: true,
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

  const advancedByUser = new Map<string, AdvancedAction[]>();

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

      // Fire-and-forget notification (rule 16). Failure must never break the
      // actual step advance or affect the run's summary counts.
      notifyRelanceAdvance(creance, toStepIndex, target.actionLabel).catch((err) => {
        logger.warn("Relance scheduler: notification creation failed", {
          creanceId: creance.id,
          reason: err instanceof Error ? err.message : String(err),
        });
      });

      summary.advanced += 1;
      summary.byTrack[letter].advanced += 1;

      if (creance.assignedUserId !== null) {
        const userActions = advancedByUser.get(creance.assignedUserId) ?? [];
        userActions.push({ actionLabel: target.actionLabel, actor: target.actor });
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
