import type {
  RecoveryConditionGroup,
  RecoveryProcessStep,
  RecoveryProcessVersion,
  RecoveryProcessVersionCreateInput,
} from "@/types/recovery-process";
import { cloneTree, createConditionGroup, validateConditionTree, type ValidationError } from "./condition-builder.utils";
import { createStep, reindexSteps, stepsToInput, validateSteps, type StepValidationError } from "./step-builder.utils";

export interface CreateVersionFormValue {
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStep[];
}

export interface CreateVersionFormErrors {
  conditions: ValidationError[];
  steps: StepValidationError[];
  emptySteps: boolean;
}

export const latestVersion = (versions: RecoveryProcessVersion[]): RecoveryProcessVersion | undefined =>
  [...versions].sort((a, b) => b.versionNumber - a.versionNumber)[0];

export const nextVersionNumber = (versions: RecoveryProcessVersion[]): number =>
  (latestVersion(versions)?.versionNumber ?? 0) + 1;

export const cloneLatestVersion = (versions: RecoveryProcessVersion[]): CreateVersionFormValue => {
  const latest = latestVersion(versions);
  if (!latest) return { conditions: createConditionGroup(), steps: [createStep()] };
  return {
    conditions: cloneTree(latest.conditions) as RecoveryConditionGroup,
    steps: reindexSteps(latest.steps.map((step) => createStep({
      durationValue: step.durationValue,
      durationUnit: step.durationUnit,
      actionType: step.actionType,
      actionConfig: step.actionConfig ? structuredClone(step.actionConfig) : null,
    }))),
  };
};

export const validateCreateVersionForm = (value: CreateVersionFormValue): CreateVersionFormErrors => ({
  conditions: validateConditionTree(value.conditions),
  steps: validateSteps(value.steps),
  emptySteps: value.steps.length === 0,
});

export const isCreateVersionFormValid = (errors: CreateVersionFormErrors): boolean =>
  errors.conditions.length === 0 && errors.steps.length === 0 && !errors.emptySteps;

export const toCreateVersionInput = (value: CreateVersionFormValue): RecoveryProcessVersionCreateInput => ({
  conditions: value.conditions,
  steps: stepsToInput(value.steps),
});
