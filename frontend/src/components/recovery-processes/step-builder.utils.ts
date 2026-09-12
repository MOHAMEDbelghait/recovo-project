import type { RecoveryProcessStep, RecoveryProcessStepInput } from "@/types/recovery-process";
import { RECOVERY_ACTION_TYPES, RECOVERY_DURATION_UNITS } from "@/types/recovery-process";

const generateStepId = () => `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export const createStep = (overrides?: Partial<RecoveryProcessStep>): RecoveryProcessStep => ({
  id: generateStepId(),
  recoveryProcessVersionId: "",
  stepIndex: 0,
  durationValue: 1,
  durationUnit: "DAY",
  actionType: "PLACEHOLDER",
  actionConfig: null,
  createdAt: new Date().toISOString(),
  ...overrides,
});

export interface StepValidationError {
  index: number;
  message: "invalidDuration" | "invalidAction" | "missingDuration" | "invalidUnit";
}

/**
 * Validates a list of steps. stepIndex is not checked here; it is recomputed
 * on save so it is always contiguous.
 */
export const validateSteps = (steps: RecoveryProcessStep[]): StepValidationError[] => {
  const errors: StepValidationError[] = [];

  for (const [index, step] of steps.entries()) {
    if (typeof step.durationValue !== "number" || Number.isNaN(step.durationValue) || step.durationValue <= 0) {
      errors.push({ index, message: "invalidDuration" });
    }
    if (!RECOVERY_ACTION_TYPES.includes(step.actionType)) {
      errors.push({ index, message: "invalidAction" });
    }
    if (!RECOVERY_DURATION_UNITS.includes(step.durationUnit)) {
      errors.push({ index, message: "invalidUnit" });
    }
  }

  return errors;
};

export const areStepsValid = (steps: RecoveryProcessStep[]): boolean =>
  validateSteps(steps).length === 0;

/**
 * Recomputes stepIndex so the list is always 0..n-1 contiguous.
 */
export const reindexSteps = (steps: RecoveryProcessStep[]): RecoveryProcessStep[] =>
  steps.map((step, index) => ({ ...step, stepIndex: index }));

export const addStep = (steps: RecoveryProcessStep[]): RecoveryProcessStep[] =>
  reindexSteps([...steps, createStep()]);

export const removeStep = (steps: RecoveryProcessStep[], index: number): RecoveryProcessStep[] =>
  reindexSteps(steps.filter((_, i) => i !== index));

export const moveStepUp = (steps: RecoveryProcessStep[], index: number): RecoveryProcessStep[] => {
  if (index <= 0) return reindexSteps([...steps]);
  const next = [...steps];
  [next[index - 1], next[index]] = [next[index], next[index - 1]];
  return reindexSteps(next);
};

export const moveStepDown = (steps: RecoveryProcessStep[], index: number): RecoveryProcessStep[] => {
  if (index >= steps.length - 1) return reindexSteps([...steps]);
  const next = [...steps];
  [next[index], next[index + 1]] = [next[index + 1], next[index]];
  return reindexSteps(next);
};

/**
 * Converts the in-memory step view (with ids) to the backend save payload.
 * stepIndex is recomputed from the array order to guarantee contiguous ordering.
 */
export const stepsToInput = (steps: RecoveryProcessStep[]): RecoveryProcessStepInput[] =>
  reindexSteps(steps).map((step) => ({
    stepIndex: step.stepIndex,
    durationValue: step.durationValue,
    durationUnit: step.durationUnit,
    actionType: step.actionType,
    actionConfig: step.actionConfig,
  }));
