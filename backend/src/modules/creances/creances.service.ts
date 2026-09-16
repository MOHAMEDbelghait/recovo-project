import {
  Between,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Not,
  type FindOptionsOrder,
  type FindOptionsWhere,
  type SelectQueryBuilder,
  type EntityManager,
} from "typeorm";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { ACTIVE_CREANCE_STATUSES, TERMINAL_CREANCE_STATUSES, isAllowedCreanceTransition, isTerminalCreanceStatus } from "../../constants/creanceLifecycle.js";
import { RELANCE_EXCLUDED_STATUSES } from "../../constants/relance.js";
import type { RelanceTrackStep } from "../../constants/relance.js";
import { getRecoveryActionDisplayLabel } from "../../constants/recoveryProcess.js";
import { Creance } from "../../entities/Creance.js";
import { RecoveryProcessVersion } from "../../entities/RecoveryProcessVersion.js";
import { User, UserRole } from "../../entities/User.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { buildCreanceAmountBreakdown } from "../../utils/creanceAmounts.js";
import { buildCreanceSearchPredicate } from "../../utils/search.js";
import { shouldBypassAssignmentScope, type UserContext } from "../../utils/queryScoping.js";
import { daysSince } from "../relance-scheduler/relance-scheduler.helpers.js";
import { createNotification, buildRelanceStepNotification } from "../notifications/notifications.service.js";
import { buildRelanceProgress } from "./creances.relanceProgress.js";
import { PaymentsService } from "../payments/payments.service.js";
import type {
  CreanceSortField,
  CreanceDetail,
  CreanceListItem,
  ListCreancesQuery,
  PaginatedCreances,
  UpdateCreanceInput,
  BulkAssignCreanceInput,
  CreanceAssignmentSummary,
} from "./creances.types.js";

const creanceRepo = () => AppDataSource.getRepository(Creance);
const userRepo = () => AppDataSource.getRepository(User);

/**
 * Fields selected on the embedded account + its nested client for every
 * créance list/detail query. Defined once so list and getById can't drift on
 * which client name fields they load (rule 11 — only what's needed to resolve
 * a display name, not the whole Client).
 */
const ACCOUNT_CLIENT_SELECT = {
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
} as const;

const buildListWhere = (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): FindOptionsWhere<Creance> => {
  const { unassigned, assignedUserId, assignmentScope, status, wilaya, type, minAmount, maxAmount } = query;

  const where: FindOptionsWhere<Creance> = {};

  if (unassigned === true) {
    where.assignedUserId = IsNull();
  } else if (assignedUserId) {
    where.assignedUserId = assignedUserId;
  } else if (assignmentScope === "all-assigned") {
    where.assignedUserId = Not(IsNull());
  } else if (assignmentScope === "all") {
    // Deliberately no assignment filter — user explicitly asked for everything.
  } else if (!shouldBypassAssignmentScope(requestingUser.role)) {
    // USER default (no filter) stays scoped to their own créances.
    where.assignedUserId = requestingUser.userId;
  }

  if (status) {
    where.status = status;
  }

  // Client-level filters (wilaya, type) now live two hops away through the
  // account: Creance → Account.client.{wilaya,type}. TypeORM find-options
  // nested where generates the joins automatically.
  if (wilaya || type) {
    const clientWhere: FindOptionsWhere<Creance["account"]["client"]> = {};
    if (wilaya) clientWhere.wilaya = wilaya;
    if (type) clientWhere.type = type;
    where.account = { client: clientWhere };
  }

  if (minAmount !== undefined && maxAmount !== undefined) {
    where.amount = Between(new Decimal(minAmount), new Decimal(maxAmount));
  } else if (minAmount !== undefined) {
    where.amount = MoreThanOrEqual(new Decimal(minAmount));
  } else if (maxAmount !== undefined) {
    where.amount = LessThanOrEqual(new Decimal(maxAmount));
  }

  return where;
};

/**
 * `custcode` is no longer a Creance column — it lives on the joined Account.
 * TypeORM find-options support ordering by a nested relation path
 * (`account.custcode`), which generates the correct JOIN ... ORDER BY without
 * needing a hand-written QueryBuilder. Every other sort field is a local
 * Creance column and orders directly.
 */
const buildListOrder = (
  sortBy: CreanceSortField | undefined,
  order: "asc" | "desc" | undefined,
): FindOptionsOrder<Creance> => {
  const sortField: CreanceSortField = sortBy ?? "createdAt";
  const sortOrder = order ?? "desc";
  const dir = sortOrder.toUpperCase() as "ASC" | "DESC";
  if (sortField === "custcode") {
    return { account: { custcode: dir }, id: "ASC" };
  }
  return { [sortField]: dir, id: "ASC" } as FindOptionsOrder<Creance>;
};

/**
 * Maps a loaded Creance (with its `account.client` relation populated) to the
 * API response item. `amount` and `engagedAmount` are decimal columns — they
 * come back as Decimal instances via the transformer and are serialized to
 * fixed-point strings here (rule 19) so the JSON response never carries a
 * float.
 */
const toListItem = (
  creance: Creance,
  paidByCreance: Map<string, Decimal> = new Map(),
  recoveryProcessVersion: RecoveryProcessVersion | null = null,
): CreanceListItem => {
  // recoveryProcessVersion is excluded from the response shape but must be
  // destructured out so it is not spread into the list-item DTO.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { account, amount, engagedAmount, originalAmount, recoveryProcessVersion: _recoveryProcessVersion, ...rest } = creance;
  const paidTotal = paidByCreance.get(creance.id) ?? new Decimal(0);
  const isActive = ACTIVE_CREANCE_STATUSES.includes(creance.status);
  const remaining = isActive
    ? Decimal.max(0, originalAmount.minus(paidTotal))
    : amount;

  const recoveryProcess =
    recoveryProcessVersion?.recoveryProcess
      ? {
          id: recoveryProcessVersion.recoveryProcess.id,
          name: recoveryProcessVersion.recoveryProcess.name,
          versionId: recoveryProcessVersion.id,
          versionNumber: recoveryProcessVersion.versionNumber,
        }
      : null;

  return {
    ...rest,
    amount: amount.toFixed(2),
    engagedAmount: engagedAmount.toFixed(2),
    ...buildCreanceAmountBreakdown(originalAmount, remaining),
    recoveryProcess,
    relanceTrackId: null,
    account: {
      id: account.id,
      custcode: account.custcode,
      client: {
        id: account.client.id,
        displayName: resolveClientDisplayName(account.client),
      },
    },
  };
};

const loadRecoveryProcessVersionsForCreances = async (
  creances: readonly Pick<Creance, "recoveryProcessVersionId">[],
): Promise<Map<string, RecoveryProcessVersion>> => {
  const versionIds = [...new Set(creances.map((c) => c.recoveryProcessVersionId).filter(Boolean))];
  if (versionIds.length === 0) return new Map();
  const versions = await AppDataSource.getRepository(RecoveryProcessVersion).find({
    where: { id: In(versionIds) },
    relations: { recoveryProcess: true },
    select: {
      id: true,
      versionNumber: true,
      recoveryProcess: { id: true, name: true },
    },
  });
  return new Map(versions.map((v) => [v.id, v]));
};

/**
 * Detail projection for GET /creances/:id — everything toListItem returns,
 * plus the full relanceProgress timeline, self-contained so the frontend
 * never needs a second round-trip to GET /relance-tracks to render it.
 */
const toDetailItem = (
  creance: Creance,
  paidByCreance: Map<string, Decimal> = new Map(),
  recoveryProcessVersion: RecoveryProcessVersion | null = null,
  versionSteps: readonly RelanceTrackStep[] = [],
  now: Date = new Date(),
): CreanceDetail => {
  const relanceProgress = buildRelanceProgress(
    creance.recoveryProcessVersionId,
    versionSteps,
    creance.relanceStepIndex,
    daysSince(creance.createdAt, now),
  );

  return {
    ...toListItem(creance, paidByCreance, recoveryProcessVersion),
    relanceProgress,
  };
};

/**
 * Applies the shared list filters to a QueryBuilder so both the standard list
 * path and the atFinalStep path stay consistent. `client` and `account` aliases
 * must already be joined in the caller's query.
 */
const applyListFilters = (
  qb: SelectQueryBuilder<Creance>,
  requestingUser: UserContext,
  query: ListCreancesQuery,
): SelectQueryBuilder<Creance> => {
  const { unassigned, assignedUserId, assignmentScope, status, wilaya, type, minAmount, maxAmount } = query;

  if (unassigned === true) {
    qb.andWhere("creance.assignedUserId IS NULL");
  } else if (assignedUserId) {
    qb.andWhere("creance.assignedUserId = :assignedUserId", { assignedUserId });
  } else if (assignmentScope === "all-assigned") {
    qb.andWhere("creance.assignedUserId IS NOT NULL");
  } else if (assignmentScope === "all") {
    // Deliberately no assignment filter — user explicitly asked for everything.
  } else if (!shouldBypassAssignmentScope(requestingUser.role)) {
    // USER default (no filter) stays scoped to their own créances.
    qb.andWhere("creance.assignedUserId = :scopedUserId", { scopedUserId: requestingUser.userId });
  }

  if (status) {
    qb.andWhere("creance.status = :status", { status });
  }

  if (wilaya) {
    qb.andWhere("client.wilaya = :wilaya", { wilaya });
  }

  if (type) {
    qb.andWhere("client.type = :type", { type });
  }

  if (minAmount !== undefined) {
    qb.andWhere("creance.amount >= :minAmount", { minAmount: new Decimal(minAmount).toString() });
  }
  if (maxAmount !== undefined) {
    qb.andWhere("creance.amount <= :maxAmount", { maxAmount: new Decimal(maxAmount).toString() });
  }

  return qb;
};

/**
 * Applies standard list ordering to a QueryBuilder. `account` alias must be
 * available when sorting by custcode.
 */
const applyListOrder = (
  qb: SelectQueryBuilder<Creance>,
  sortBy: CreanceSortField | undefined,
  order: "asc" | "desc" | undefined,
): SelectQueryBuilder<Creance> => {
  const sortField = sortBy ?? "createdAt";
  const sortOrder = (order ?? "desc").toUpperCase() as "ASC" | "DESC";
  if (sortField === "custcode") {
    qb.orderBy("account.custcode", sortOrder).addOrderBy("creance.id", "ASC");
  } else {
    qb.orderBy(`creance.${sortField}`, sortOrder).addOrderBy("creance.id", "ASC");
  }
  return qb;
};

/**
 * SQL predicate that is true when a créance is at the last step of its
 * persisted, immutable recovery-process version. It is true when no step
 * of the version has a higher stepIndex than the créance's current
 * relanceStepIndex.
 */
const finalStepPredicate = `
  NOT EXISTS (
    SELECT 1
    FROM "recovery_process_steps" s
    WHERE s."recoveryProcessVersionId" = creance."recoveryProcessVersionId"
      AND s."stepIndex" > creance."relanceStepIndex"
  )
`;

/**
 * QueryBuilder path for GET /creances?atFinalStep=true. The final-step
 * condition depends on the persisted version's steps and is expressed as
 * an anti-join in SQL. All other filters and scoping rules mirror the standard path.
 */
const listAtFinalStep = async (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): Promise<PaginatedCreances> => {
  const { page, limit, sortBy, order, search } = query;

  const qb = creanceRepo()
    .createQueryBuilder("creance")
    .leftJoinAndSelect("creance.account", "account")
    .leftJoinAndSelect("account.client", "client")
    .where(finalStepPredicate)
    .andWhere("creance.status NOT IN (:...resolvedStatuses)", {
      resolvedStatuses: [...TERMINAL_CREANCE_STATUSES, "DISPUTED"],
    });

  applyListFilters(qb, requestingUser, query);

  if (search) {
    const [predicate, params] = buildCreanceSearchPredicate(search);
    qb.andWhere(predicate, params);
  }

  applyListOrder(qb, sortBy, order);

  qb.skip((page - 1) * limit).take(limit);

  // leftJoinAndSelect pulls the related Account/Client rows needed for the
  // list-item projection. The standard list path uses an explicit select to
  // avoid Account billing columns; here the joined columns are acceptable
  // because this is a small review queue, and using joins guarantees correct
  // hydration of the nested relation objects via QueryBuilder.
  const [rows, total] = await qb.getManyAndCount();
  const activeCreanceIds = rows
    .filter((row) => ACTIVE_CREANCE_STATUSES.includes(row.status))
    .map((row) => row.id);
  const paidByCreance =
    activeCreanceIds.length > 0
      ? await PaymentsService.confirmedTotalsForCreanceIds(activeCreanceIds)
      : new Map<string, Decimal>();
  const versionById = await loadRecoveryProcessVersionsForCreances(rows);
  const items = rows.map((row) => toListItem(row, paidByCreance, versionById.get(row.recoveryProcessVersionId) ?? null));

  return { items, page, limit, total };
};

const CREANCE_LIST_SELECT = [
  "creance.id",
  "creance.assignedUserId",
  "creance.amount",
  "creance.originalAmount",
  "creance.unpaidInvoiceCount",
  "creance.engagedAmount",
  "creance.cardNum",
  "creance.blacklistReason",
  "creance.status",
  "creance.writeOffReason",
  "creance.writeOffAt",
  "creance.lastSyncedAt",
  "creance.createdAt",
  "creance.updatedAt",
  "creance.recoveryProcessVersionId",
  "creance.relanceStepIndex",
  "account.id",
  "account.custcode",
  "account.phone",
  "client.id",
  "client.type",
  "client.lastName",
  "client.firstName",
  "client.organizationName",
  "client.nameField1",
  "client.nameField2",
] as const;

/**
 * QueryBuilder path for GET /creances?search=... — case-insensitive partial
 * match across account custcode, créance reference, and the owning client's
 * name/registry fields. Reuses the shared list filters/order helpers so the
 * search path stays aligned with the standard list behavior.
 */
const listWithSearch = async (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): Promise<PaginatedCreances> => {
  const { page, limit, sortBy, order, search } = query;

  const qb = creanceRepo()
    .createQueryBuilder("creance")
    .leftJoinAndSelect("creance.account", "account")
    .leftJoinAndSelect("account.client", "client")
    .select([...CREANCE_LIST_SELECT]);

  applyListFilters(qb, requestingUser, query);

  if (search) {
    const [predicate, params] = buildCreanceSearchPredicate(search);
    qb.andWhere(predicate, params);
  }

  applyListOrder(qb, sortBy, order);

  qb.skip((page - 1) * limit).take(limit);

  const [rows, total] = await qb.getManyAndCount();
  const activeCreanceIds = rows
    .filter((row) => ACTIVE_CREANCE_STATUSES.includes(row.status))
    .map((row) => row.id);
  const paidByCreance =
    activeCreanceIds.length > 0
      ? await PaymentsService.confirmedTotalsForCreanceIds(activeCreanceIds)
      : new Map<string, Decimal>();
  const versionById = await loadRecoveryProcessVersionsForCreances(rows);
  const items = rows.map((row) => toListItem(row, paidByCreance, versionById.get(row.recoveryProcessVersionId) ?? null));

  return { items, page, limit, total };
};

const list = async (
  requestingUser: UserContext,
  query: ListCreancesQuery,
): Promise<PaginatedCreances> => {
  // atFinalStep is checked BEFORE search so that the two combine with AND
  // semantics (rule 8 — documented filter contract). listAtFinalStep already
  // applies the search predicate (and every other shared filter) via
  // applyListFilters + buildCreanceSearchPredicate, so routing here when both
  // are present keeps the final-step queue correct instead of silently
  // falling through to the unfiltered search path.
  if (query.atFinalStep) {
    return listAtFinalStep(requestingUser, query);
  }

  if (query.search) {
    return listWithSearch(requestingUser, query);
  }

  const { page, limit, sortBy, order } = query;

  const where = buildListWhere(requestingUser, query);
  const orderClause = buildListOrder(sortBy, order);

  // Two-hop join (Creance → Account → Client) via find-options relations.
  // Default "join" relation strategy emits one SQL statement with the joins,
  // no per-row follow-up queries (rule 11). Only the fields needed for the
  // list item + display name resolution are selected.
  const [rows, total] = await creanceRepo().findAndCount({
    where,
    relations: { account: { client: true } },
    select: {
      id: true,
      assignedUserId: true,
      amount: true,
      originalAmount: true,
      unpaidInvoiceCount: true,
      engagedAmount: true,
      cardNum: true,
      blacklistReason: true,
      status: true,
      writeOffReason: true,
      writeOffAt: true,
      lastSyncedAt: true,
      recoveryProcessVersionId: true,
      relanceStepIndex: true,
      createdAt: true,
      updatedAt: true,
      account: ACCOUNT_CLIENT_SELECT,
    },
    order: orderClause,
    skip: (page - 1) * limit,
    take: limit,
  });

  const activeCreanceIds = rows
    .filter((row) => ACTIVE_CREANCE_STATUSES.includes(row.status))
    .map((row) => row.id);
  const paidByCreance =
    activeCreanceIds.length > 0
      ? await PaymentsService.confirmedTotalsForCreanceIds(activeCreanceIds)
      : new Map<string, Decimal>();
  const versionById = await loadRecoveryProcessVersionsForCreances(rows);
  const items = rows.map((row) => toListItem(row, paidByCreance, versionById.get(row.recoveryProcessVersionId) ?? null));

  return { items, page, limit, total };
};

const getById = async (
  requestingUser: UserContext,
  creanceId: string,
  auditMeta?: { ipAddress: string | null; userAgent: string | null },
): Promise<CreanceDetail> => {
  const creance = await creanceRepo().findOne({
    where: { id: creanceId },
    relations: { account: { client: true } },
    select: {
      id: true,
      assignedUserId: true,
      amount: true,
      originalAmount: true,
      unpaidInvoiceCount: true,
      engagedAmount: true,
      cardNum: true,
      blacklistReason: true,
      status: true,
      writeOffReason: true,
      writeOffAt: true,
      lastSyncedAt: true,
      recoveryProcessVersionId: true,
      relanceStepIndex: true,
      createdAt: true,
      updatedAt: true,
      account: ACCOUNT_CLIENT_SELECT,
    },
  });

  const version =
    creance && creance.recoveryProcessVersionId
      ? await AppDataSource.getRepository(RecoveryProcessVersion).findOne({
          where: { id: creance.recoveryProcessVersionId },
          relations: { steps: true, recoveryProcess: true },
          select: {
            id: true,
            versionNumber: true,
            recoveryProcess: { id: true, name: true },
          },
        })
      : null;
  const versionSteps = version?.steps ?? [];

  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  // Audit only when a USER deliberately fetches a créance assigned to someone
  // else (not for lists, unassigned, or own créance; not for ADMIN).
  if (
    auditMeta !== undefined &&
    requestingUser.role === UserRole.USER &&
    creance.assignedUserId !== null &&
    creance.assignedUserId !== requestingUser.userId
  ) {
    audit({
      userId: requestingUser.userId,
      username: requestingUser.username,
      action: AUDIT_ACTIONS.CREANCE_VIEWED_OTHER_USER,
      entity: "CREANCE",
      entityId: creanceId,
      ipAddress: auditMeta.ipAddress,
      userAgent: auditMeta.userAgent,
      payload: {
        creanceId,
        assignedUserId: creance.assignedUserId,
      },
    }).catch(() => {});
  }

  const paidByCreance = ACTIVE_CREANCE_STATUSES.includes(creance.status)
    ? await PaymentsService.confirmedTotalsForCreanceIds([creance.id])
    : new Map<string, Decimal>();

  const mappedVersionSteps: RelanceTrackStep[] = versionSteps
    .sort((a, b) => a.stepIndex - b.stepIndex)
    .map((step, index, sorted) => {
      const cumulativeDays = sorted
        .slice(0, index + 1)
        .reduce((sum, s) => sum + s.durationValue, 0);
      const actor = step.actionType === "PLACEHOLDER"
        ? (step.actionConfig
            ? (() => {
                try {
                  const config = JSON.parse(step.actionConfig) as Record<string, unknown>;
                  return typeof config.legacyActor === "string" ? (config.legacyActor as RelanceTrackStep["actor"]) : null;
                } catch {
                  return null;
                }
              })()
            : null)
        : null;
      return {
        stepIndex: step.stepIndex,
        daysSinceCreation: cumulativeDays,
        actionLabel: getRecoveryActionDisplayLabel(step.actionType, step.actionConfig),
        actor,
      };
    });

  return toDetailItem(creance, paidByCreance, version, mappedVersionSteps);
};

const update = async (
  actingUser: UserContext,
  creanceId: string,
  dto: UpdateCreanceInput,
): Promise<CreanceDetail> => {
  const canAccess = await canAccessCreance(actingUser, creanceId);
  if (!canAccess) {
    throw new AppError("Créance not found", 404);
  }

  // Rule 27 — empty update guard.
  if (
    dto.status === undefined &&
    dto.blacklistReason === undefined &&
    dto.writeOffReason === undefined
  ) {
    throw new AppError("No changes provided", 400);
  }

  if (dto.status === "PROMISED") {
    throw new AppError(
      "Cannot set PROMISED directly — log an interaction with a promised amount and date instead",
      400,
    );
  }

  const creance = await creanceRepo().findOne({ where: { id: creanceId } });
  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  const oldStatus = creance.status;

  // Terminal status guard: terminal statuses (PAID, UNRECOVERED,
  // WRITTEN_OFF) are permanently closed — no status update is accepted on a
  // terminal créance, including same-status updates. This catches terminal →
  // active, terminal → terminal, and terminal → same terminal. A future
  // reopen feature, if needed, would be a separate explicit endpoint.
  if (dto.status !== undefined && isTerminalCreanceStatus(oldStatus)) {
    // WRITTEN_OFF → WRITTEN_OFF gets a specific message because the Zod
    // schema forces the caller to supply a writeOffReason that would
    // otherwise be silently dropped.
    if (oldStatus === "WRITTEN_OFF" && dto.status === "WRITTEN_OFF") {
      throw new AppError(
        "Créance is already WRITTEN_OFF — re-write-off is not allowed",
        403,
      );
    }
    throw new AppError(
      `Status transition from ${oldStatus} to ${dto.status} is not allowed`,
      403,
    );
  }

  // State machine enforcement (rule 32 — single source of truth in
  // creanceLifecycle.ts). Zod validates the enum + WRITTEN_OFF/writeOffReason
  // pairing, but only the service can validate the transition because it
  // needs the current persisted status. PENDING is not a valid destination
  // from any status; every active→active and active→terminal transition is
  // checked against ALLOWED_CREANCE_TRANSITIONS.
  if (dto.status !== undefined && dto.status !== oldStatus) {
    if (!isAllowedCreanceTransition(oldStatus, dto.status)) {
      throw new AppError(
        `Status transition from ${oldStatus} to ${dto.status} is not allowed`,
        403,
      );
    }
  }

  const isWriteOffTransition = dto.status === "WRITTEN_OFF" && oldStatus !== "WRITTEN_OFF";

  if (dto.status !== undefined) {
    creance.status = dto.status;
  }
  if (dto.blacklistReason !== undefined) {
    creance.blacklistReason = dto.blacklistReason;
  }
  if (isWriteOffTransition) {
    creance.writeOffReason = dto.writeOffReason!;
    creance.writeOffAt = new Date();
  }

  await creanceRepo().save(creance);

  if (dto.status !== undefined && dto.status !== oldStatus) {
    audit({
      userId: actingUser.userId,
      username: actingUser.username,
      action: AUDIT_ACTIONS.CREANCE_STATUS_CHANGED,
      entity: "CREANCE",
      entityId: creanceId,
      payload: { oldStatus, newStatus: dto.status },
    }).catch(() => {});

    if (isWriteOffTransition) {
      audit({
        userId: actingUser.userId,
        username: actingUser.username,
        action: AUDIT_ACTIONS.WRITE_OFF_APPLIED,
        entity: "CREANCE",
        entityId: creanceId,
        payload: { reason: dto.writeOffReason },
      }).catch(() => {});
    }
  }

  return getById(actingUser, creanceId);
};

/**
 * Shared validation for any assignment (single or bulk): the target user must
 * exist and be active. Throws the same errors the existing single assignment
 * endpoint already produced.
 */
const validateAssignee = async (targetAssignedUserId: string): Promise<User> => {
  const targetUser = await userRepo().findOne({
    where: { id: targetAssignedUserId },
    select: { id: true, isActive: true },
  });

  if (!targetUser) {
    throw new AppError("Target user not found", 404);
  }

  if (!targetUser.isActive) {
    throw new AppError("User is inactive and cannot be assigned créances", 400);
  }

  return targetUser;
};

const assign = async (
  creanceId: string,
  targetAssignedUserId: string,
  actingUser: UserContext,
): Promise<Creance> => {
  if (!shouldBypassAssignmentScope(actingUser.role)) {
    throw new AppError("You do not have permission to perform this action", 403);
  }

  const creance = await creanceRepo().findOne({ where: { id: creanceId } });
  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  await validateAssignee(targetAssignedUserId);

  const previousAssignedUserId = creance.assignedUserId;
  creance.assignedUserId = targetAssignedUserId;

  const updatedCreance = await creanceRepo().save(creance);

  audit({
    userId: actingUser.userId,
    username: actingUser.username,
    action: AUDIT_ACTIONS.CREANCE_REASSIGNED,
    entity: "CREANCE",
    entityId: creance.id,
    payload: {
      previousAssignedUserId,
      newAssignedUserId: targetAssignedUserId,
    },
  }).catch(() => {});

  return updatedCreance;
};

export interface BulkAssignResult {
  requested: number;
  assigned: number;
}

const bulkAssign = async (
  dto: BulkAssignCreanceInput,
  actingUser: UserContext,
): Promise<BulkAssignResult> => {
  if (!shouldBypassAssignmentScope(actingUser.role)) {
    throw new AppError("You do not have permission to perform this action", 403);
  }

  await validateAssignee(dto.assignedUserId);

  const previousAssignments = new Map<string, string | null>();

  const result = await AppDataSource.transaction(async (manager) => {
    const creanceRepository = manager.getRepository(Creance);

    // Load all requested créances first so we can fail atomically if any are
    // missing and so we preserve the previous assignee for the audit trail.
    const creances = await creanceRepository.find({
      where: { id: In(dto.creanceIds) },
      select: { id: true, assignedUserId: true },
    });

    if (creances.length !== dto.creanceIds.length) {
      throw new AppError("One or more créances not found", 404);
    }

    for (const creance of creances) {
      previousAssignments.set(creance.id, creance.assignedUserId);
      creance.assignedUserId = dto.assignedUserId;
    }

    await creanceRepository.save(creances);

    return { requested: dto.creanceIds.length, assigned: creances.length };
  });

  // Fire-and-forget audit outside the transaction (rule 16).
  audit({
    userId: actingUser.userId,
    username: actingUser.username,
    action: AUDIT_ACTIONS.BULK_CREANCE_REASSIGNED,
    entity: "CREANCE",
    entityId: null,
    payload: {
      assignedUserId: dto.assignedUserId,
      creanceIds: dto.creanceIds,
      previousAssignedUserIds: Object.fromEntries(previousAssignments),
    },
  }).catch(() => {});

  return result;
};

/**
 * Manual relanceStepIndex override. This deliberately bypasses the aging-based
 * scheduler for a single write, but it does NOT reset the aging anchor:
 * Creance.createdAt is unchanged, so the next scheduler run will recompute the
 * same days-since-creation step and, if that computed step is higher than the
 * manually set value, will silently overwrite it back upward. Setting a step
 * that is higher than the computed one sticks permanently, because the scheduler
 * only ever advances (`target.stepIndex > creance.relanceStepIndex`) and never
 * reverts. A true "restart the sequence" feature would need an aging-anchor
 * reset, which is out of scope here.
 *
 * The valid range depends on the persisted recovery-process version's steps.
 */
const setRelanceStep = async (
  actingUser: UserContext,
  creanceId: string,
  newStepIndex: number,
): Promise<CreanceDetail> => {
  const canAccess = await canAccessCreance(actingUser, creanceId);
  if (!canAccess) {
    throw new AppError("Créance not found", 404);
  }

  const creance = await creanceRepo().findOne({
    where: { id: creanceId },
    relations: { account: true },
    select: {
      id: true,
      assignedUserId: true,
      status: true,
      recoveryProcessVersionId: true,
      relanceStepIndex: true,
      account: { id: true, custcode: true },
    },
  });
  if (!creance) {
    throw new AppError("Créance not found", 404);
  }

  if (RELANCE_EXCLUDED_STATUSES.includes(creance.status)) {
    throw new AppError(
      "Cannot manually set relance step on a resolved or escalated créance",
      400,
    );
  }

  if (!creance.recoveryProcessVersionId) {
    throw new AppError("Créance has no recovery process version assigned", 400);
  }

  const version = await AppDataSource.getRepository(RecoveryProcessVersion).findOne({
    where: { id: creance.recoveryProcessVersionId },
    relations: { steps: true },
  });
  if (!version) {
    throw new AppError("Recovery process version for this créance not found", 500);
  }

  const sortedSteps = [...version.steps].sort((a, b) => a.stepIndex - b.stepIndex);
  const maxStepIndex = sortedSteps.length > 0 ? sortedSteps[sortedSteps.length - 1].stepIndex : 0;

  if (newStepIndex > maxStepIndex) {
    throw new AppError(
      `relanceStepIndex must be between 0 and ${maxStepIndex} for this créance's current recovery-process version`,
      400,
    );
  }

  const oldStepIndex = creance.relanceStepIndex;

  // Rule 27 — empty/no-op update guard.
  if (newStepIndex === oldStepIndex) {
    throw new AppError("No changes provided", 400);
  }

  // Move relanceStepIndex and its companion timestamp together, exactly as
  // the scheduler does — these two fields are never written independently.
  await creanceRepo().update(
    { id: creanceId },
    { relanceStepIndex: newStepIndex, relanceStepUpdatedAt: new Date() },
  );

  audit({
    userId: actingUser.userId,
    username: actingUser.username,
    action: AUDIT_ACTIONS.RELANCE_STEP_MANUALLY_SET,
    entity: "CREANCE",
    entityId: creanceId,
    payload: { oldStepIndex, newStepIndex, recoveryProcessVersionId: creance.recoveryProcessVersionId },
  }).catch(() => {});

  // Manual override advancing to a higher step is still a version-level hit,
  // so notify the same way the scheduler does. Decreases are not advances.
  if (newStepIndex > oldStepIndex) {
    const stepConfig = sortedSteps.find((s) => s.stepIndex === newStepIndex)?.actionConfig;
    const config = stepConfig ? (JSON.parse(stepConfig) as Record<string, unknown>) : {};
    const actionLabel = typeof config.legacyActionLabel === "string" ? config.legacyActionLabel : "COLLECT_DATA_DES";
    const isUnassigned = creance.assignedUserId === null;
    const { type, title, message } = buildRelanceStepNotification(
      creance.account.custcode,
      newStepIndex,
      actionLabel,
      isUnassigned,
    );

    (async () => {
      try {
        if (isUnassigned) {
          const admins = await userRepo().find({
            where: { role: UserRole.ADMIN, isActive: true },
            select: { id: true },
          });
          for (const admin of admins) {
            createNotification(admin.id, type, title, message, creanceId).catch(() => {});
          }
        } else {
          createNotification(creance.assignedUserId!, type, title, message, creanceId).catch(() => {});
        }
      } catch {
        // Notification failure must not break the manual override response.
      }
    })();
  }

  return getById(actingUser, creanceId);
};

const assignmentSummary = async (): Promise<CreanceAssignmentSummary[]> => {
  const rows = await creanceRepo()
    .createQueryBuilder("creance")
    .select("creance.assignedUserId", "userId")
    .addSelect("user.username", "username")
    .addSelect("COUNT(creance.id)", "creanceCount")
    .addSelect("SUM(creance.amount)", "totalAmount")
    .leftJoin(User, "user", "user.id = creance.assignedUserId")
    .groupBy("creance.assignedUserId")
    .addGroupBy("user.username")
    .orderBy("COUNT(creance.id)", "DESC")
    .getRawMany<{
      userId: string | null;
      username: string | null;
      creanceCount: string | number;
      totalAmount: string | number | null;
    }>();

  return rows.map((row) => ({
    userId: row.userId,
    username: row.username,
    creanceCount: Number(row.creanceCount),
    totalAmount:
      row.totalAmount !== null
        ? new Decimal(String(row.totalAmount)).toFixed(2)
        : "0.00",
  }));
};

const canAccessCreance = async (
  user: UserContext,
  creanceId: string,
): Promise<boolean> => {
  if (shouldBypassAssignmentScope(user.role)) {
    const exists = await creanceRepo().findOne({
      where: { id: creanceId },
      select: { id: true },
    });
    return !!exists;
  }

  const assigned = await creanceRepo().findOne({
    where: { id: creanceId, assignedUserId: user.userId },
    select: { id: true },
  });
  return !!assigned;
};

const canReadCreance = async (
  _user: UserContext,
  creanceId: string,
): Promise<boolean> => {
  const exists = await creanceRepo().findOne({
    where: { id: creanceId },
    select: { id: true },
  });
  return !!exists;
};

/**
 * Returns the current active créance for the given account, or null if none
 * exists. "Active" means the créance's status is in ACTIVE_CREANCE_STATUSES
 * (the case is still open). An optional EntityManager can be passed to run
 * inside an existing transaction — critical for the one-active-créance guard,
 * where the check and the subsequent insert must share the same transaction
 * boundary.
 */
const findActiveCreanceForAccount = async (
  accountId: string,
  manager?: EntityManager,
): Promise<Creance | null> => {
  const repo = manager
    ? manager.getRepository(Creance)
    : creanceRepo();
  const currentCreances = await repo.find({
    where: {
      accountId,
      status: In([...ACTIVE_CREANCE_STATUSES]),
    },
    select: { id: true, status: true, accountId: true },
    take: 2,
  });
  if (currentCreances.length > 1) {
    throw new AppError("This account has multiple current créances", 409);
  }
  return currentCreances[0] ?? null;
};

/**
 * Guards that an account does not already have an active créance. If one
 * exists, throws a 409 Conflict error. Must be called within the same
 * transaction that will create the new créance to avoid TOCTOU races.
 */
const guardOneActiveCreancePerAccount = async (
  accountId: string,
  manager?: EntityManager,
): Promise<void> => {
  const existing = await findActiveCreanceForAccount(accountId, manager);
  if (existing) {
    throw new AppError(
      "This account already has an active créance — a new one cannot be created until the existing case is resolved",
      409,
    );
  }
};

export const CreancesService = {
  list,
  getById,
  update,
  assign,
  bulkAssign,
  setRelanceStep,
  canAccessCreance,
  canReadCreance,
  assignmentSummary,
  findActiveCreanceForAccount,
  guardOneActiveCreancePerAccount,
};

