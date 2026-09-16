import { z } from "zod";
import { CLIENT_TYPE } from "../../entities/Client.js";
import { CREANCE_STATUS, WRITE_OFF_REASONS, type Creance } from "../../entities/Creance.js";
import { pageSizeSchema } from "../../utils/pagination.js";
import { minAmountThresholdSchema, maxAmountThresholdSchema } from "../../constants/amountFilters.js";
import type { CreanceAmountBreakdown } from "../../utils/creanceAmounts.js";
import type { ActorType } from "../../constants/relance.js";
import type { RecoveryProcessRef } from "../../types/creanceSummary.js";

export const CREANCE_SORT_FIELDS = ["amount", "lastSyncedAt", "custcode", "createdAt"] as const;
export type CreanceSortField = (typeof CREANCE_SORT_FIELDS)[number];

export const ListCreancesQuerySchema = pageSizeSchema.extend({
  unassigned: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === "true" ? true : val === "false" ? false : undefined)),
  assignedUserId: z.string().uuid().optional(),
  assignmentScope: z.enum(["all", "all-assigned"]).optional(),
  status: z.enum(CREANCE_STATUS).optional(),
  sortBy: z.enum(CREANCE_SORT_FIELDS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  wilaya: z.string().optional(),
  type: z.enum(CLIENT_TYPE).optional(),
  // Preset "amount at least X" facet — see constants/amountFilters.ts for
  // the fixed threshold list shared with GET /clients.
  minAmount: minAmountThresholdSchema,
  maxAmount: maxAmountThresholdSchema,
  atFinalStep: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => (val === "true" ? true : val === "false" ? false : undefined)),
  search: z.string().transform((val) => val.trim() || undefined).optional(),
});

export type ListCreancesQuery = z.infer<typeof ListCreancesQuerySchema>;

export const AssignCreanceSchema = z.object({
  assignedUserId: z.string().uuid(),
});

export type AssignCreanceInput = z.infer<typeof AssignCreanceSchema>;

const BULK_ASSIGN_MAX_CREANCES = 100;

export const BulkAssignCreanceSchema = z.object({
  creanceIds: z
    .array(z.string().uuid())
    .min(1, "At least one créance ID is required")
    .max(BULK_ASSIGN_MAX_CREANCES, `Cannot assign more than ${BULK_ASSIGN_MAX_CREANCES} créances at once`)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      { message: "creanceIds must not contain duplicates" },
    ),
  assignedUserId: z.string().uuid(),
});

export type BulkAssignCreanceInput = z.infer<typeof BulkAssignCreanceSchema>;

export const CreanceIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export type CreanceIdParams = z.infer<typeof CreanceIdParamsSchema>;

export const UpdateCreanceSchema = z
  .object({
    status: z.enum(CREANCE_STATUS).optional(),
    blacklistReason: z.string().max(500).nullable().optional(),
    writeOffReason: z.enum(WRITE_OFF_REASONS).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  })
  .refine(
    (data) => {
      if (data.status === "WRITTEN_OFF" && !data.writeOffReason) return false;
      if (data.writeOffReason && data.status !== "WRITTEN_OFF") return false;
      return true;
    },
    {
      message:
        "writeOffReason is required when status is WRITTEN_OFF, and writeOffReason may only be provided with status WRITTEN_OFF",
      path: ["writeOffReason"],
    },
  );

export type UpdateCreanceInput = z.infer<typeof UpdateCreanceSchema>;

// No fixed upper bound here — the valid range depends on the target
// créance's persisted recovery-process version.
export const SetRelanceStepSchema = z.object({
  relanceStepIndex: z.number().int().min(0),
});

export type SetRelanceStepInput = z.infer<typeof SetRelanceStepSchema>;

export const ExportCreancesQuerySchema = ListCreancesQuerySchema.extend({
  format: z.enum(["csv", "xlsx"]),
});

export type ExportCreancesQuery = z.infer<typeof ExportCreancesQuerySchema>;

/**
 * Deliberately minimal embed — just enough for a frontend group header
 * (Stripe expand-style), not a substitute for GET /clients/:id.
 */
export interface CreanceClientRef {
  id: string;
  displayName: string;
}

/**
 * Minimal account reference embedded on each créance list/detail item.
 *
 * `custcode` is included so the créance list/detail views can show the UI's
 * "COMPTE" column/link without a second round trip. Just id + custcode — not
 * the account's full raw billing fields (those live on GET /accounts/:id).
 *
 * DESIGN CHOICE (noted for prompt 5's OpenAPI documentation): the client
 * reference is nested UNDER the account (`account.client`), mirroring the
 * actual entity graph (Creance → Account → Client) rather than flattened
 * alongside the account. This keeps the response shape honest about the
 * 3-tier model and means a future account-without-client edge case wouldn't
 * need a shape change. Consumers read `creance.account.custcode` for the
 * "COMPTE" column and `creance.account.client.displayName` for the group
 * header.
 */
export interface CreanceAccountRef {
  id: string;
  custcode: string;
  client: CreanceClientRef;
}

/**
 * A créance as returned by the list/detail endpoints.
 *
 * `client` is no longer a direct Creance relation (it's nested under `account`
 * after the 3-tier restructure), so the old `Omit<Creance, "client" | ...>`
 * is replaced with an explicit pick of Creance's own fields plus the embedded
 * `account` reference (which itself embeds the client reference).
 *
 * `amount` and `engagedAmount` are serialized as fixed-point strings (rule 19
 * — decimal columns come back as Decimal instances via the transformer and are
 * stringified to avoid floating-point precision loss in the JSON response).
 */
export type CreanceListItem = Omit<
  Creance,
  | "account"
  | "assignedUser"
  | "recoveryProcessVersion"
  | "amount"
  | "engagedAmount"
  | "originalAmount"
> & {
  amount: string;
  engagedAmount: string;
} & CreanceAmountBreakdown & {
  account: CreanceAccountRef;
  /**
   * Authoritative recovery process reference for this créance.
   * Replaces the deprecated relanceTrackId display.
   */
  recoveryProcess: RecoveryProcessRef | null;
  /**
   * Derived, read-only legacy track identifier for backwards compatibility.
   * Non-null only for the four default migrated process versions.
   * @deprecated Use recoveryProcess instead.
   */
  relanceTrackId: string | null;
};

export interface PaginatedCreances {
  items: CreanceListItem[];
  page: number;
  limit: number;
  total: number;
}

export type CreanceAssignmentSummary = {
  userId: string | null;
  username: string | null;
  creanceCount: number;
  totalAmount: string;
};

/** One track step as rendered in a créance's timeline, with progress flags. */
export interface RelanceProgressStepItem {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: string;
  actor: ActorType | null;
  completed: boolean;
  isCurrent: boolean;
}

/**
 * The step the créance is progressing toward, plus how far along it is
 * time-wise. Absent (`null`) when currentStepIndex is already the version's
 * last step — nothing further to progress toward within this version.
 */
export interface RelanceProgressNextStep {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: string;
  actor: ActorType | null;
  daysRemaining: number;
  progressPercent: number;
}

/**
 * Self-contained relance timeline data for one créance — everything a
 * timeline UI needs, embedded on the detail response so no second
 * round-trip to GET /relance-tracks is required to render it.
 */
export interface RelanceProgress {
  versionId: string;
  daysSinceCreation: number;
  currentStepIndex: number;
  steps: RelanceProgressStepItem[];
  nextStep: RelanceProgressNextStep | null;
}

/**
 * The detail response for GET /creances/:id — CreanceListItem plus the full
 * relanceProgress timeline. Not used for the list endpoint (rule 32 —
 * list rows stay lightweight; only the detail view embeds the full track).
 */
export type CreanceDetail = CreanceListItem & {
  relanceProgress: RelanceProgress;
};
