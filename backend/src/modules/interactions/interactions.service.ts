import { Decimal } from "decimal.js";
import { AppDataSource } from "../../config/data-source.js";
import { Creance } from "../../entities/Creance.js";
import { Interaction } from "../../entities/Interaction.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { formatDateOnly } from "../../utils/formatDateOnly.js";
import { CreancesService } from "../creances/creances.service.js";
import { shouldBypassAssignmentScope, type UserContext } from "../../utils/queryScoping.js";
import type { CreateInteractionInput, InteractionResponse, ListInteractionsQuery, UpdateInteractionInput } from "./interactions.types.js";

// Statuses that are "terminal" or "escalated" — a payment promise logged
// against one of these does not override the status. The interaction is still
// recorded (the contact attempt is a real event worth keeping), but the status
// side-effect is suppressed to avoid silently un-escalating a legal case.
const PROMISED_ELIGIBLE_STATUSES: Creance["status"][] = ["PENDING", "IN_PROGRESS"];

const interactionRepo = () => AppDataSource.getRepository(Interaction);
const creanceRepo = () => AppDataSource.getRepository(Creance);

/**
 * Maps an Interaction entity to its API response shape. `promisedDate` is
 * serialized as `YYYY-MM-DD` (date-only, UTC) and `promisedAmount` as a
 * fixed-point string (rule 19).
 */
const toResponse = (interaction: Interaction): InteractionResponse => ({
  id: interaction.id,
  creanceId: interaction.creanceId,
  clientId: interaction.clientId,
  type: interaction.type,
  notes: interaction.notes,
  promisedAmount: interaction.promisedAmount?.toFixed(2) ?? null,
  promisedDate: formatDateOnly(interaction.promisedDate),
  createdByUserId: interaction.createdByUserId,
  createdAt: interaction.createdAt.toISOString(),
  updatedAt: interaction.updatedAt.toISOString(),
});

const list = async (
  user: UserContext,
  creanceId: string,
  query: ListInteractionsQuery,
) => {
  const { page, limit } = query;

  const canRead = await CreancesService.canReadCreance(user, creanceId);
  if (!canRead) throw new AppError("Créance not found", 404);

  const [items, total] = await interactionRepo().findAndCount({
    where: { creanceId },
    select: {
      id: true,
      creanceId: true,
      clientId: true,
      type: true,
      notes: true,
      promisedAmount: true,
      promisedDate: true,
      createdByUserId: true,
      createdAt: true,
      updatedAt: true,
    },
    order: { createdAt: "DESC" },
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items: items.map(toResponse), page, limit, total };
};

const create = async (
  user: UserContext,
  creanceId: string,
  dto: CreateInteractionInput,
  ipAddress: string | null,
  userAgent: string | null,
) => {
  // Load creance to get clientId, current status, and assignee. A USER must
  // still be the assignee (or an ADMIN) to log an interaction; everyone may
  // read the history (handled in `list`). Non-existent créance returns 404,
  // non-assignee write returns 403.
  const creance = await creanceRepo().findOne({
    where: { id: creanceId },
    relations: { account: true },
    select: {
      id: true,
      status: true,
      assignedUserId: true,
      account: { id: true, clientId: true },
    },
  });
  if (!creance) throw new AppError("Créance not found", 404);
  if (
    !shouldBypassAssignmentScope(user.role) &&
    creance.assignedUserId !== user.userId
  ) {
    throw new AppError("You are not assigned to this créance", 403);
  }

  const promisedAmount =
    dto.promisedAmount !== undefined ? new Decimal(dto.promisedAmount) : null;
  const promisedDate =
    dto.promisedDate !== undefined ? new Date(dto.promisedDate) : null;

  // Determine whether the PROMISED status side-effect should fire.
  // Condition: both fields present AND créance is in an eligible (non-terminal) status.
  const shouldSetPromised =
    promisedAmount !== null &&
    promisedDate !== null &&
    PROMISED_ELIGIBLE_STATUSES.includes(creance.status);

  const oldStatus = creance.status;

  // Multi-table write: interaction create + optional status update → transaction (rule 15).
  const interaction = await AppDataSource.transaction(async (manager) => {
    const saved = await manager.getRepository(Interaction).save(
      manager.getRepository(Interaction).create({
        creanceId,
        clientId: creance.account.clientId,
        type: dto.type,
        notes: dto.notes,
        promisedAmount,
        promisedDate,
        createdByUserId: user.userId,
      }),
    );

    if (shouldSetPromised) {
      await manager
        .getRepository(Creance)
        .update({ id: creanceId }, { status: "PROMISED" });
    }

    return saved;
  });

  // Audits fire outside the transaction (rule 15/16 — non-blocking side effects).
  audit({
    userId: user.userId,
    username: user.username,
    action: AUDIT_ACTIONS.INTERACTION_LOGGED,
    entity: "INTERACTION",
    entityId: interaction.id,
    ipAddress,
    userAgent,
    payload: { creanceId, type: dto.type, hasPromise: shouldSetPromised },
  }).catch(() => {});

  if (shouldSetPromised) {
    // Separate audit entry — both facts are independently meaningful.
    audit({
      userId: user.userId,
      username: user.username,
      action: AUDIT_ACTIONS.CREANCE_STATUS_CHANGED,
      entity: "CREANCE",
      entityId: creanceId,
      ipAddress,
      userAgent,
      payload: {
        oldStatus,
        newStatus: "PROMISED",
        triggeredBy: "interaction_promised_amount_date",
        interactionId: interaction.id,
      },
    }).catch(() => {});
  }

  return toResponse(interaction);
};

const update = async (
  user: UserContext,
  creanceId: string,
  interactionId: string,
  dto: UpdateInteractionInput,
  ipAddress: string | null,
  userAgent: string | null,
) => {
  const interaction = await interactionRepo().findOne({
    where: { id: interactionId, creanceId },
  });
  if (!interaction) {
    throw new AppError("Interaction not found", 404);
  }

  // Editing is restricted to the original creator or an elevated role.
  // This is deliberately narrower than the create permission (assignee + elevated),
  // because editing is "correct your own record," not a general edit right.
  if (
    interaction.createdByUserId !== user.userId &&
    !shouldBypassAssignmentScope(user.role)
  ) {
    throw new AppError("You can only edit interactions you created", 403);
  }

  // Rule 27 — empty update guard.
  if (
    dto.type === undefined &&
    dto.notes === undefined &&
    dto.promisedAmount === undefined &&
    dto.promisedDate === undefined
  ) {
    throw new AppError("No changes provided", 400);
  }

  const changes: Record<string, { old: unknown; new: unknown }> = {};

  if (dto.type !== undefined) {
    changes.type = { old: interaction.type, new: dto.type };
    interaction.type = dto.type;
  }

  if (dto.notes !== undefined) {
    changes.notes = { old: interaction.notes, new: dto.notes };
    interaction.notes = dto.notes;
  }

  if (dto.promisedAmount !== undefined) {
    changes.promisedAmount = {
      old: interaction.promisedAmount?.toFixed(2) ?? null,
      new: dto.promisedAmount,
    };
    interaction.promisedAmount = new Decimal(dto.promisedAmount);
  }

  if (dto.promisedDate !== undefined) {
    changes.promisedDate = {
      old: interaction.promisedDate?.toISOString().split("T")[0] ?? null,
      new: dto.promisedDate,
    };
    interaction.promisedDate = new Date(dto.promisedDate);
  }

  // IMPORTANT: editing an interaction — including adding, changing, or
  // removing promisedAmount/promisedDate — NEVER changes the parent créance's
  // status. The PROMISED side-effect only ever fires from create, not from edit.
  // Re-evaluating status on edit would reopen the same terminal-status
  // complexity the original PROMISED logic was careful about.
  const saved = await interactionRepo().save(interaction);

  audit({
    userId: user.userId,
    username: user.username,
    action: AUDIT_ACTIONS.INTERACTION_MODIFIED,
    entity: "INTERACTION",
    entityId: interactionId,
    ipAddress,
    userAgent,
    payload: { creanceId, changes },
  }).catch(() => {});

  return toResponse(saved);
};

export const InteractionsService = { list, create, update };
