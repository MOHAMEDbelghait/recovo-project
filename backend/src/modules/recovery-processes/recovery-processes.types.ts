import { z } from "zod";
import {
  RECOVERY_ACTION_TYPES,
  RECOVERY_CONDITION_FIELDS,
  RECOVERY_CONDITION_OPERATORS,
  RECOVERY_DURATION_UNITS,
  RECOVERY_LOGICAL_OPERATORS,
  RECOVERY_PROCESS_STATUSES,
} from "../../constants/recoveryProcess.js";
import { CLIENT_TYPE } from "../../entities/Client.js";
import type {
  RecoveryActionType,
  RecoveryConditionField,
  RecoveryConditionOperator,
  RecoveryDurationUnit,
  RecoveryLogicalOperator,
  RecoveryProcessStatus,
} from "../../constants/recoveryProcess.js";
import type { ClientType } from "../../entities/Client.js";

export const RecoveryProcessStatusSchema = z.enum(RECOVERY_PROCESS_STATUSES);

export const RecoveryConditionFieldSchema = z.enum(RECOVERY_CONDITION_FIELDS);
export const RecoveryConditionOperatorSchema = z.enum(RECOVERY_CONDITION_OPERATORS);
export const RecoveryLogicalOperatorSchema = z.enum(RECOVERY_LOGICAL_OPERATORS);
export const RecoveryDurationUnitSchema = z.enum(RECOVERY_DURATION_UNITS);
export const RecoveryActionTypeSchema = z.enum(RECOVERY_ACTION_TYPES);

/**
 * Leaf condition: a single comparison against a Creance fact.
 */
export interface RecoveryConditionLeaf {
  type: "condition";
  field: RecoveryConditionField;
  operator: RecoveryConditionOperator;
  value: number | ClientType | boolean;
}

export const RecoveryConditionLeafSchema: z.ZodType<RecoveryConditionLeaf> = z.object({
  type: z.literal("condition"),
  field: RecoveryConditionFieldSchema,
  operator: RecoveryConditionOperatorSchema,
  value: z.union([z.number(), z.enum(CLIENT_TYPE), z.boolean()]),
});

/**
 * Logical group of conditions and/or nested groups.
 */
export interface RecoveryConditionGroup {
  type: "group";
  operator: RecoveryLogicalOperator;
  children: RecoveryConditionNode[];
}

export type RecoveryConditionNode = RecoveryConditionLeaf | RecoveryConditionGroup;

export const RecoveryConditionGroupSchema: z.ZodType<RecoveryConditionGroup> = z.object({
  type: z.literal("group"),
  operator: RecoveryLogicalOperatorSchema,
  children: z.lazy(() => RecoveryConditionNodeSchema.array().min(1)),
});

export const RecoveryConditionNodeSchema: z.ZodType<RecoveryConditionNode> = z.union([
  RecoveryConditionLeafSchema,
  RecoveryConditionGroupSchema,
]);

export const RecoveryConditionGroupInputSchema = RecoveryConditionGroupSchema;

export interface RecoveryProcessStepInput {
  stepIndex: number;
  durationValue: number;
  durationUnit: RecoveryDurationUnit;
  actionType?: RecoveryActionType;
  actionConfig?: Record<string, unknown> | null;
}

const PlaceholderActionConfigSchema = z.object({
  legacyActionLabel: z.string().min(1).max(255).optional(),
  legacyActor: z.string().min(1).max(255).optional(),
}).strict();

const SmsActionConfigSchema = z.object({
  message: z.string().trim().min(1).max(1600),
}).strict();

const EmailActionConfigSchema = z.object({
  subject: z.string().trim().min(1).max(255),
  body: z.string().trim().min(1).max(5000),
}).strict();

const ReminderCallActionConfigSchema = z.object({
  purpose: z.string().trim().min(1).max(255),
}).strict();

export const RecoveryProcessStepInputSchema = z.object({
  stepIndex: z.number().int().min(0),
  durationValue: z.number().int().min(1),
  durationUnit: RecoveryDurationUnitSchema,
  actionType: RecoveryActionTypeSchema.optional(),
  actionConfig: z.record(z.string(), z.unknown()).nullable().optional(),
}).superRefine((step, context) => {
  const actionType = step.actionType ?? "PLACEHOLDER";
  const schema = actionType === "SMS"
    ? SmsActionConfigSchema
    : actionType === "EMAIL"
      ? EmailActionConfigSchema
      : actionType === "REMINDER_CALL"
        ? ReminderCallActionConfigSchema
        : PlaceholderActionConfigSchema.nullable().optional();
  const result = schema.safeParse(step.actionConfig);
  if (!result.success) {
    context.addIssue({
      code: "custom",
      path: ["actionConfig"],
      message: `Invalid ${actionType} action configuration`,
    });
  }
});

export interface RecoveryProcessVersionInput {
  versionNumber: number;
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStepInput[];
}

const contiguousStepsRefine = (steps: { stepIndex: number }[]): boolean => {
  const sorted = [...steps].sort((a, b) => a.stepIndex - b.stepIndex);
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i].stepIndex !== i) return false;
  }
  return true;
};

export const RecoveryProcessVersionInputSchema = z.object({
  versionNumber: z.number().int().min(1),
  conditions: RecoveryConditionGroupInputSchema,
  steps: RecoveryProcessStepInputSchema.array().min(1).refine(contiguousStepsRefine, {
    message: "Step indexes must be contiguous starting at 0",
  }),
});

export interface RecoveryProcessInput {
  name: string;
  description?: string | null;
  priority: number;
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStepInput[];
}

export const RecoveryProcessInputSchema = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().max(2000).nullable().optional(),
  priority: z.number().int().min(0),
  conditions: RecoveryConditionGroupInputSchema,
  steps: RecoveryProcessStepInputSchema.array().min(1).refine(contiguousStepsRefine, {
    message: "Step indexes must be contiguous starting at 0",
  }),
});

export interface RecoveryProcessUpdateInput {
  name?: string;
  description?: string | null;
  status?: RecoveryProcessStatus;
  priority?: number;
}

export const RecoveryProcessUpdateInputSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(2000).nullable().optional(),
  status: RecoveryProcessStatusSchema.optional(),
  priority: z.number().int().min(0).optional(),
});

export interface RecoveryProcessListItem {
  id: string;
  name: string;
  description: string | null;
  status: RecoveryProcessStatus;
  priority: number;
  createdAt: Date;
  updatedAt: Date;
  createdByUserId: string | null;
}

export interface RecoveryProcessVersionListItem {
  id: string;
  recoveryProcessId: string;
  versionNumber: number;
  isImmutable: boolean;
  createdAt: Date;
  createdByUserId: string | null;
}

export interface RecoveryProcessVersionDetail extends RecoveryProcessVersionListItem {
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStepResponse[];
}

export interface RecoveryProcessStepResponse {
  id: string;
  stepIndex: number;
  durationValue: number;
  durationUnit: RecoveryDurationUnit;
  actionType: RecoveryActionType;
  actionConfig: Record<string, unknown> | null;
  createdAt: Date;
}

export interface RecoveryProcessDetail extends RecoveryProcessListItem {
  versions: RecoveryProcessVersionDetail[];
}

export interface RecoveryProcessVersionCreateInput {
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStepInput[];
}

export const RecoveryProcessVersionCreateInputSchema = z.object({
  conditions: RecoveryConditionGroupInputSchema,
  steps: RecoveryProcessStepInputSchema.array().min(1).refine(contiguousStepsRefine, {
    message: "Step indexes must be contiguous starting at 0",
  }),
});

export interface RecoveryProcessVersionConditionUpdateInput {
  conditions: RecoveryConditionGroup;
}

export const RecoveryProcessVersionConditionUpdateInputSchema = z.object({
  conditions: RecoveryConditionGroupInputSchema,
});

export interface RecoveryProcessVersionStepsUpdateInput {
  steps: RecoveryProcessStepInput[];
}

export const RecoveryProcessVersionStepsUpdateInputSchema = z.object({
  steps: RecoveryProcessStepInputSchema.array().min(1).refine(contiguousStepsRefine, {
    message: "Step indexes must be contiguous starting at 0",
  }),
});

export type RecoveryProcessInputDto = z.infer<typeof RecoveryProcessInputSchema>;
export type RecoveryProcessUpdateInputDto = z.infer<typeof RecoveryProcessUpdateInputSchema>;
export type RecoveryProcessVersionCreateInputDto = z.infer<typeof RecoveryProcessVersionCreateInputSchema>;
export type RecoveryProcessVersionConditionUpdateInputDto = z.infer<typeof RecoveryProcessVersionConditionUpdateInputSchema>;
export type RecoveryProcessVersionStepsUpdateInputDto = z.infer<typeof RecoveryProcessVersionStepsUpdateInputSchema>;

export const RecoveryProcessIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const RecoveryProcessVersionCreateParamsSchema = z.object({
  processId: z.string().uuid(),
});

export const RecoveryProcessVersionIdParamsSchema = z.object({
  versionId: z.string().uuid(),
});

export type RecoveryProcessIdParamsDto = z.infer<typeof RecoveryProcessIdParamsSchema>;
export type RecoveryProcessVersionCreateParamsDto = z.infer<typeof RecoveryProcessVersionCreateParamsSchema>;
export type RecoveryProcessVersionIdParamsDto = z.infer<typeof RecoveryProcessVersionIdParamsSchema>;
