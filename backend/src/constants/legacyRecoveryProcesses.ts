import type { RecoveryProcessInputDto } from "../modules/recovery-processes/recovery-processes.types.js";
import { DEFAULT_RECOVERY_VERSION_IDS, DEFAULT_RECOVERY_VERSION_STEPS } from "./defaultRecoveryProcess.js";
import {
  RecoveryActionType,
  RecoveryConditionField,
  RecoveryConditionOperator,
  RecoveryDurationUnit,
  RecoveryLogicalOperator,
} from "./recoveryProcess.js";

export interface LegacyRecoveryProcessDefinition extends RecoveryProcessInputDto {
  legacyTrackId: "TRACK_A" | "TRACK_B" | "TRACK_C" | "TRACK_D";
}

const condition = (field: RecoveryConditionField, operator: RecoveryConditionOperator, value: number | boolean) => ({
  type: "condition" as const,
  field,
  operator,
  value,
});

const group = (...children: ReturnType<typeof condition>[]) => ({
  type: "group" as const,
  operator: RecoveryLogicalOperator.AND,
  children,
});

const relativeSteps = (versionId: string) => {
  let previousDay = 0;
  return (DEFAULT_RECOVERY_VERSION_STEPS[versionId] ?? []).map((step) => {
    const durationValue = step.daysSinceCreation - previousDay;
    previousDay = step.daysSinceCreation;
    return {
      stepIndex: step.stepIndex,
      durationValue,
      durationUnit: RecoveryDurationUnit.DAY,
      actionType: RecoveryActionType.PLACEHOLDER,
      actionConfig: {
        legacyActionLabel: step.actionLabel,
        legacyActor: step.actor,
      },
    };
  });
};

export const LEGACY_RECOVERY_PROCESS_DEFINITIONS: readonly LegacyRecoveryProcessDefinition[] = [
  {
    legacyTrackId: "TRACK_A",
    name: "Track A",
    description: "Legacy recovery track for créances with amount at least 200,000 DZD.",
    priority: 0,
    conditions: group(condition(RecoveryConditionField.AMOUNT, RecoveryConditionOperator.GTE, 200_000)),
    steps: relativeSteps(DEFAULT_RECOVERY_VERSION_IDS.TRACK_A),
  },
  {
    legacyTrackId: "TRACK_B",
    name: "Track B",
    description: "Legacy recovery track for créances from 30,000 DZD up to 199,999.99 DZD.",
    priority: 1,
    conditions: group(
      condition(RecoveryConditionField.AMOUNT, RecoveryConditionOperator.GTE, 30_000),
      condition(RecoveryConditionField.AMOUNT, RecoveryConditionOperator.LT, 200_000),
    ),
    steps: relativeSteps(DEFAULT_RECOVERY_VERSION_IDS.TRACK_B),
  },
  {
    legacyTrackId: "TRACK_C",
    name: "Track C",
    description: "Legacy recovery track for créances below 30,000 DZD whose account has a phone number.",
    priority: 2,
    conditions: group(
      condition(RecoveryConditionField.AMOUNT, RecoveryConditionOperator.LT, 30_000),
      condition(RecoveryConditionField.ACCOUNT_HAS_PHONE, RecoveryConditionOperator.EQ, true),
    ),
    steps: relativeSteps(DEFAULT_RECOVERY_VERSION_IDS.TRACK_C),
  },
  {
    legacyTrackId: "TRACK_D",
    name: "Track D",
    description: "Legacy recovery track for créances below 30,000 DZD whose account has no phone number.",
    priority: 3,
    conditions: group(
      condition(RecoveryConditionField.AMOUNT, RecoveryConditionOperator.LT, 30_000),
      condition(RecoveryConditionField.ACCOUNT_HAS_PHONE, RecoveryConditionOperator.EQ, false),
    ),
    steps: relativeSteps(DEFAULT_RECOVERY_VERSION_IDS.TRACK_D),
  },
] as const;
