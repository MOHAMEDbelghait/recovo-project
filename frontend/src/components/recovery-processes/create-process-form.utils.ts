import type {
  RecoveryConditionGroup,
  RecoveryProcessCreateInput,
  RecoveryProcessStep,
} from "@/types/recovery-process";
import { validateConditionTree, type ValidationError } from "./condition-builder.utils";
import { stepsToInput, validateSteps, type StepValidationError } from "./step-builder.utils";

export interface CreateProcessFormValue {
  name: string;
  description: string;
  priority: number;
  conditions: RecoveryConditionGroup;
  steps: RecoveryProcessStep[];
}

export interface CreateProcessFormErrors {
  name?: "required" | "tooLong";
  description?: "tooLong";
  priority?: "invalid";
  conditions: ValidationError[];
  steps: StepValidationError[];
  emptySteps: boolean;
}

export const validateCreateProcessForm = (value: CreateProcessFormValue): CreateProcessFormErrors => ({
  name: value.name.trim().length === 0 ? "required" : value.name.trim().length > 255 ? "tooLong" : undefined,
  description: value.description.length > 2000 ? "tooLong" : undefined,
  priority: !Number.isInteger(value.priority) || value.priority < 0 ? "invalid" : undefined,
  conditions: validateConditionTree(value.conditions),
  steps: validateSteps(value.steps),
  emptySteps: value.steps.length === 0,
});

export const isCreateProcessFormValid = (errors: CreateProcessFormErrors): boolean =>
  !errors.name &&
  !errors.description &&
  !errors.priority &&
  errors.conditions.length === 0 &&
  errors.steps.length === 0 &&
  !errors.emptySteps;

export const toCreateRecoveryProcessInput = (value: CreateProcessFormValue): RecoveryProcessCreateInput => ({
  name: value.name.trim(),
  description: value.description.trim() || null,
  priority: value.priority,
  conditions: value.conditions,
  steps: stepsToInput(value.steps),
});
