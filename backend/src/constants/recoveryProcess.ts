/**
 * Recovery Process domain — replaces the old fixed A/B/C/D relance tracks.
 *
 * A RecoveryProcess is a reusable, versioned definition describing how a
 * Créance should be handled. Each version carries a structured condition tree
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
 * Recovery action types. The seven supported admin-configurable actions are
 * the canonical set; PLACEHOLDER is retained only for legacy pinned versions
 * and is not selectable in the StepBuilder.
 */
export enum RecoveryActionType {
  PLACEHOLDER = "PLACEHOLDER",
  EMAIL = "EMAIL",
  CALL = "CALL",
  SMS = "SMS",
  REMINDER_LETTER = "REMINDER_LETTER",
  AMICABLE_RECOVERY = "AMICABLE_RECOVERY",
  FORMAL_NOTICE = "FORMAL_NOTICE",
  LEGAL_ACTION = "LEGAL_ACTION",
}

export const RECOVERY_ACTION_TYPES = [
  RecoveryActionType.PLACEHOLDER,
  RecoveryActionType.EMAIL,
  RecoveryActionType.CALL,
  RecoveryActionType.SMS,
  RecoveryActionType.REMINDER_LETTER,
  RecoveryActionType.AMICABLE_RECOVERY,
  RecoveryActionType.FORMAL_NOTICE,
  RecoveryActionType.LEGAL_ACTION,
] as const;

/**
 * Actions that may be configured by an admin in the StepBuilder.
 * PLACEHOLDER is excluded — it is only for legacy/test compatibility.
 */
export const RECOVERY_USER_ACTION_TYPES = [
  RecoveryActionType.EMAIL,
  RecoveryActionType.CALL,
  RecoveryActionType.SMS,
  RecoveryActionType.REMINDER_LETTER,
  RecoveryActionType.AMICABLE_RECOVERY,
  RecoveryActionType.FORMAL_NOTICE,
  RecoveryActionType.LEGAL_ACTION,
] as const;

export type RecoveryUserActionType = (typeof RECOVERY_USER_ACTION_TYPES)[number];

export const RECOVERY_ACTION_DISPLAY_LABELS: Record<RecoveryUserActionType, string> = {
  [RecoveryActionType.EMAIL]: "Email",
  [RecoveryActionType.CALL]: "Call",
  [RecoveryActionType.SMS]: "SMS",
  [RecoveryActionType.REMINDER_LETTER]: "Reminder letter",
  [RecoveryActionType.AMICABLE_RECOVERY]: "Amicable recovery",
  [RecoveryActionType.FORMAL_NOTICE]: "Formal notice",
  [RecoveryActionType.LEGAL_ACTION]: "Legal action",
};

/**
 * Returns the user-facing display label for a recovery action.
 * For legacy PLACEHOLDER steps it returns the preserved `legacyActionLabel`
 * from `actionConfig` so historical labels are not silently translated.
 */
export const getRecoveryActionDisplayLabel = (
  actionType: RecoveryActionType,
  actionConfig: string | null,
): string => {
  if (actionType === RecoveryActionType.PLACEHOLDER) {
    if (!actionConfig) return "Legacy action";
    try {
      const config = JSON.parse(actionConfig) as Record<string, unknown>;
      return typeof config.legacyActionLabel === "string" ? config.legacyActionLabel : "Legacy action";
    } catch {
      return "Legacy action";
    }
  }
  return RECOVERY_ACTION_DISPLAY_LABELS[actionType as RecoveryUserActionType] ?? actionType;
};

/**
 * Returns the actor for a recovery action.
 * Legacy PLACEHOLDER steps preserve the `legacyActor`; all other actions
 * report the system actor because the simple step model has no per-step actor.
 */
export const getRecoveryActionActor = (
  actionType: RecoveryActionType,
  actionConfig: string | null,
): string => {
  if (actionType === RecoveryActionType.PLACEHOLDER) {
    if (!actionConfig) return "BDC";
    try {
      const config = JSON.parse(actionConfig) as Record<string, unknown>;
      return typeof config.legacyActor === "string" ? config.legacyActor : "BDC";
    } catch {
      return "BDC";
    }
  }
  return "SYSTEM";
};
