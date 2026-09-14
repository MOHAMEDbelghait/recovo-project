/**
 * Mirrors backend/src/constants/recoveryProcess.ts and the RecoveryProcess
 * entities. These types are the exact frontend representation of the backend
 * condition schema — no separate frontend model is introduced.
 */

export const RECOVERY_PROCESS_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type RecoveryProcessStatus = (typeof RECOVERY_PROCESS_STATUSES)[number];

export const CLIENT_TYPES = ["INDIVIDUAL", "ORGANIZATION"] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

export const RECOVERY_CONDITION_FIELDS = ["AMOUNT", "UNPAID_INVOICE_COUNT", "CUSTOMER_TYPE", "ACCOUNT_HAS_PHONE"] as const;
export type RecoveryConditionField = (typeof RECOVERY_CONDITION_FIELDS)[number];

export const RECOVERY_CONDITION_OPERATORS = ["=", "!=", ">", ">=", "<", "<="] as const;
export type RecoveryConditionOperator = (typeof RECOVERY_CONDITION_OPERATORS)[number];

export const RECOVERY_LOGICAL_OPERATORS = ["AND", "OR"] as const;
export type RecoveryLogicalOperator = (typeof RECOVERY_LOGICAL_OPERATORS)[number];

export const RECOVERY_ACTION_TYPES = ["PLACEHOLDER", "SMS", "EMAIL", "REMINDER_CALL"] as const;
export type RecoveryActionType = (typeof RECOVERY_ACTION_TYPES)[number];

export const RECOVERY_DURATION_UNITS = ["DAY"] as const;
export type RecoveryDurationUnit = (typeof RECOVERY_DURATION_UNITS)[number];

export interface RecoveryConditionLeaf {
  type: "condition";
  field: RecoveryConditionField;
  operator: RecoveryConditionOperator;
  value: number | ClientType | boolean;
}

export interface RecoveryConditionGroup {
  type: "group";
  operator: RecoveryLogicalOperator;
  children: RecoveryConditionNode[];
}

export type RecoveryConditionNode = RecoveryConditionLeaf | RecoveryConditionGroup;

export interface RecoveryProcessVersion {
  id: string;
  recoveryProcessId: string;
  versionNumber: number;
  conditions: RecoveryConditionGroup;
  isImmutable: boolean;
  createdByUserId: string | null;
  createdAt: string;
  steps: RecoveryProcessStep[];
}

export interface RecoveryProcessStep {
  id: string;
  recoveryProcessVersionId: string;
  stepIndex: number;
  durationValue: number;
  durationUnit: RecoveryDurationUnit;
  actionType: RecoveryActionType;
  actionConfig: Record<string, unknown> | null;
  createdAt: string;
}

export interface RecoveryProcessListItem {
  id: string;
  name: string;
  description: string | null;
  status: RecoveryProcessStatus;
  priority: number;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecoveryProcess extends RecoveryProcessListItem {
  versions: RecoveryProcessVersion[];
}

export interface RecoveryProcessCreateInput {
  name: string;
  description: string | null;
  priority: number;
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStepInput[];
}

export interface RecoveryProcessUpdateInput {
  name?: string;
  description?: string | null;
  status?: RecoveryProcessStatus;
  priority?: number;
}

export interface RecoveryProcessVersionCreateInput {
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStepInput[];
}

export interface RecoveryConditionUpdateInput {
  conditions: RecoveryConditionGroup;
}

export interface RecoveryProcessStepInput {
  stepIndex: number;
  durationValue: number;
  durationUnit: RecoveryDurationUnit;
  actionType: RecoveryActionType;
  actionConfig: Record<string, unknown> | null;
}

export interface RecoveryProcessVersionStepsUpdateInput {
  steps: RecoveryProcessStepInput[];
}
