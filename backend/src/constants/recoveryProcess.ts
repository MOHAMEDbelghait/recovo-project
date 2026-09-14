/**
 * Recovery Process domain — replaces the old fixed A/B/C/D relance tracks.
 *
 * A RecoveryProcess is a reusable, versioned definition describing how a
 * Creance should be handled. Each version carries a structured condition tree
 * and an ordered list of steps. Once a version is assigned to any Creance it
 * becomes immutable.
 */

export enum RecoveryProcessStatus {
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE",
}

export const RECOVERY_PROCESS_STATUSES = [RecoveryProcessStatus.ACTIVE, RecoveryProcessStatus.INACTIVE] as const;

export enum RecoveryConditionField {
  AMOUNT = "AMOUNT",
  UNPAID_INVOICE_COUNT = "UNPAID_INVOICE_COUNT",
  CUSTOMER_TYPE = "CUSTOMER_TYPE",
  ACCOUNT_HAS_PHONE = "ACCOUNT_HAS_PHONE",
}

export const RECOVERY_CONDITION_FIELDS = [
  RecoveryConditionField.AMOUNT,
  RecoveryConditionField.UNPAID_INVOICE_COUNT,
  RecoveryConditionField.CUSTOMER_TYPE,
  RecoveryConditionField.ACCOUNT_HAS_PHONE,
] as const;

export enum RecoveryConditionOperator {
  EQ = "=",
  NEQ = "!=",
  GT = ">",
  GTE = ">=",
  LT = "<",
  LTE = "<=",
}

export const RECOVERY_CONDITION_OPERATORS = [
  RecoveryConditionOperator.EQ,
  RecoveryConditionOperator.NEQ,
  RecoveryConditionOperator.GT,
  RecoveryConditionOperator.GTE,
  RecoveryConditionOperator.LT,
  RecoveryConditionOperator.LTE,
] as const;

export enum RecoveryLogicalOperator {
  AND = "AND",
  OR = "OR",
}

export const RECOVERY_LOGICAL_OPERATORS = [RecoveryLogicalOperator.AND, RecoveryLogicalOperator.OR] as const;

/**
 * Supported duration units for step scheduling. Kept narrow intentionally —
 * extend only after the scheduler is updated to understand the new unit.
 */
export enum RecoveryDurationUnit {
  DAY = "DAY",
}

export const RECOVERY_DURATION_UNITS = [RecoveryDurationUnit.DAY] as const;

/**
 * Supported recovery action types. Provider-backed actions are routed through
 * RecoveryStepExecutor; vendor-specific delivery remains outside this domain.
 */
export enum RecoveryActionType {
  PLACEHOLDER = "PLACEHOLDER",
  SMS = "SMS",
  EMAIL = "EMAIL",
  REMINDER_CALL = "REMINDER_CALL",
}

export const RECOVERY_ACTION_TYPES = [
  RecoveryActionType.PLACEHOLDER,
  RecoveryActionType.SMS,
  RecoveryActionType.EMAIL,
  RecoveryActionType.REMINDER_CALL,
] as const;
