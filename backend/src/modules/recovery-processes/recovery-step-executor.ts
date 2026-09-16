import { getRecoveryActionActor, getRecoveryActionDisplayLabel, RecoveryActionType } from "../../constants/recoveryProcess.js";
import type { Creance } from "../../entities/Creance.js";
import { logger } from "../../utils/logger.js";

export interface RecoveryActionResult {
  success: boolean;
  allowAdvance: boolean;
  actionLabel: string | null;
  actor: string | null;
  message: string;
  externalReference?: string;
}

export interface RecoveryStep {
  id: string;
  stepIndex: number;
  durationValue: number;
  durationUnit: string;
  actionType: RecoveryActionType;
  actionConfig: string | null;
}

export interface StepExecutionContext {
  creance: Creance;
  step: RecoveryStep;
  versionId: string;
  now: Date;
  idempotencyKey: string;
}

/**
 * Executes the action attached to a recovery process step.
 *
 * The simple step model has no action-specific configuration, so every
 * supported action currently returns a deterministic "would execute" result
 * and allows scheduler advancement. Real provider integrations can be wired
 * into the switch cases later without changing the step schema.
 */
export const RecoveryStepExecutor = {
  execute: async (context: StepExecutionContext): Promise<RecoveryActionResult> => {
    const { creance, step, versionId } = context;

    switch (step.actionType) {
      case RecoveryActionType.PLACEHOLDER:
      case RecoveryActionType.EMAIL:
      case RecoveryActionType.CALL:
      case RecoveryActionType.SMS:
      case RecoveryActionType.REMINDER_LETTER:
      case RecoveryActionType.AMICABLE_RECOVERY:
      case RecoveryActionType.FORMAL_NOTICE:
      case RecoveryActionType.LEGAL_ACTION: {
        const actionLabel = getRecoveryActionDisplayLabel(step.actionType, step.actionConfig);
        const actor = getRecoveryActionActor(step.actionType, step.actionConfig);
        const message = `would execute ${actionLabel} for version ${versionId}, step ${step.stepIndex} — no provider wired up, nothing transmitted`;
        logger.debug("Recovery step executed", {
          creanceId: creance.id,
          versionId,
          stepIndex: step.stepIndex,
          actionType: step.actionType,
          actionLabel,
          actor,
        });
        return { success: true, allowAdvance: true, actionLabel, actor, message };
      }
      default: {
        const message = `Unknown recovery action type ${step.actionType} for version ${versionId}, step ${step.stepIndex}`;
        logger.warn(message, {
          creanceId: creance.id,
          versionId,
          stepIndex: step.stepIndex,
          actionType: step.actionType,
        });
        return {
          success: false,
          allowAdvance: false,
          actionLabel: null,
          actor: null,
          message,
        };
      }
    }
  },
};
