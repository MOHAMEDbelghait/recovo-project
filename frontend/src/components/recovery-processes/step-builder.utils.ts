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
  message: "invalidDuration" | "invalidAction" | "missingDuration" | "invalidUnit" | "invalidConfig";
}

/**
 * Validates a list of steps. stepIndex is not checked here; it is recomputed
 * on save so it is always contiguous.
 */
const hasExactKeys = (value: Record<string, unknown>, keys: string[]): boolean =>
  Object.keys(value).sort().join("|") === [...keys].sort().join("|");

const isValidActionConfig = (step: RecoveryProcessStep): boolean => {
  const config = step.actionConfig;
  if (step.actionType === "PLACEHOLDER") {
    if (config === null) return true;
    const keys = Object.keys(config);
    return keys.every((key) => key === "legacyActionLabel" || key === "legacyActor") &&
      keys.every((key) => typeof config[key] === "string" && (config[key] as string).length > 0);
  }
  if (!config) return false;
  if (step.actionType === "SMS") {
    return hasExactKeys(config, ["message"]) &&
      typeof config.message === "string" && config.message.trim().length > 0 && config.message.length <= 1600;
  }
  if (step.actionType === "EMAIL") {
    return hasExactKeys(config, ["subject", "body"]) &&
      typeof config.subject === "string" && config.subject.trim().length > 0 && config.subject.length <= 255 &&
      typeof config.body === "string" && config.body.trim().length > 0 && config.body.length <= 5000;
  }
  if (step.actionType === "REMINDER_CALL") {
    return hasExactKeys(config, ["purpose"]) &&
      typeof config.purpose === "string" && config.purpose.trim().length > 0 && config.purpose.length <= 255;
  }
  return false;
};

export const validateSteps = (steps: RecoveryProcessStep[]): StepValidationError[] => {
  const errors: StepValidationError[] = [];

  for (const [index, step] of steps.entries()) {
    if (typeof step.durationValue !== "number" || !Number.isInteger(step.durationValue) || step.durationValue <= 0) {
      errors.push({ index, message: "invalidDuration" });
    }
    const validAction = RECOVERY_ACTION_TYPES.includes(step.actionType);
    if (!validAction) {
      errors.push({ index, message: "invalidAction" });
    }
    if (!RECOVERY_DURATION_UNITS.includes(step.durationUnit)) {
      errors.push({ index, message: "invalidUnit" });
    }
    if (validAction && !isValidActionConfig(step)) {
      errors.push({ index, message: "invalidConfig" });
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
