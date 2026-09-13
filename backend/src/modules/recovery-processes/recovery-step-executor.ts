import { RecoveryActionType } from "../../constants/recoveryProcess.js";
import type { Creance } from "../../entities/Creance.js";
import { logger } from "../../utils/logger.js";

export interface RecoveryActionResult {
  executed: boolean;
  allowAdvance: boolean;
  actionLabel: string | null;
  actor: string | null;
  message: string;
}

export interface RecoveryStep {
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
}

/**
 * Executes the action attached to a recovery process step.
 *
 * This is a deliberately small boundary: the scheduler decides *when* to run a
 * step and whether to advance; this executor decides *what the action means*
 * and returns a structured result.
 *
 * Real SMS/email/telephony providers are NOT wired in yet. The PLACEHOLDER
 * action returns a deterministic, testable "would have sent" result and allows
 * advancement. Future providers can be added as explicit branches without
 * touching the scheduler.
 */
export const RecoveryStepExecutor = {
  execute: async (context: StepExecutionContext): Promise<RecoveryActionResult> => {
    const { creance, step, versionId } = context;

    switch (step.actionType) {
      case RecoveryActionType.PLACEHOLDER: {
        const actionLabel = deriveActionLabel(step);
        const actor = deriveActor(step);
        const message = `would have sent via ${actor} (${actionLabel}, version ${versionId}, step ${step.stepIndex}) — no provider wired up, nothing transmitted`;
        logger.debug("Recovery step executed (placeholder)", {
          creanceId: creance.id,
          versionId,
          stepIndex: step.stepIndex,
          actionLabel,
          actor,
        });
        return {
          executed: true,
          allowAdvance: true,
          actionLabel,
          actor,
          message,
        };
      }
      default: {
        // Unknown action types are treated as a no-op that still allows
        // advancement so the process doesn’t get stuck on a misconfigured step.
        const message = `Unknown recovery action type ${step.actionType} for version ${versionId}, step ${step.stepIndex} — skipping and allowing advancement`;
        logger.warn(message, {
          creanceId: creance.id,
          versionId,
          stepIndex: step.stepIndex,
          actionType: step.actionType,
        });
        return {
          executed: false,
          allowAdvance: true,
          actionLabel: null,
          actor: null,
          message,
        };
      }
    }
  },
};

const deriveActionLabel = (step: RecoveryStep): string => {
  if (!step.actionConfig) return "PLACEHOLDER";
  try {
    const config = JSON.parse(step.actionConfig) as Record<string, unknown>;
    return typeof config.legacyActionLabel === "string" ? config.legacyActionLabel : "PLACEHOLDER";
  } catch {
    return "PLACEHOLDER";
  }
};

const deriveActor = (step: RecoveryStep): string => {
  if (!step.actionConfig) return "BDC";
  try {
    const config = JSON.parse(step.actionConfig) as Record<string, unknown>;
    return typeof config.legacyActor === "string" ? config.legacyActor : "BDC";
  } catch {
    return "BDC";
  }
};
