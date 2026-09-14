import { RecoveryActionType } from "../../constants/recoveryProcess.js";
import type { Creance } from "../../entities/Creance.js";
import { logger } from "../../utils/logger.js";
import {
  defaultRecoveryActionProviders,
  type RecoveryActionProviders,
} from "./recovery-action-providers.js";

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

interface SmsActionConfig {
  message: string;
}

interface EmailActionConfig {
  subject: string;
  body: string;
}

interface ReminderCallActionConfig {
  purpose: string;
}

const parseConfig = <T>(raw: string | null): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

/**
 * Executes the action attached to a recovery process step.
 *
 * This is a deliberately small boundary: the scheduler decides *when* to run a
 * step and whether to advance; this executor decides *what the action means*
 * and returns a structured result.
 *
 * Provider-backed actions depend only on provider interfaces. The default SMS
 * and email providers fail closed until a concrete integration is configured.
 */
export const createRecoveryStepExecutor = (providers: RecoveryActionProviders) => ({
  execute: async (context: StepExecutionContext): Promise<RecoveryActionResult> => {
    const { creance, step, versionId, idempotencyKey } = context;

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
        return { success: true, allowAdvance: true, actionLabel, actor, message };
      }
      case RecoveryActionType.SMS: {
        const config = parseConfig<SmsActionConfig>(step.actionConfig);
        const recipient = creance.account?.phone;
        if (!config?.message || !recipient) {
          return {
            success: false,
            allowAdvance: false,
            actionLabel: "SMS",
            actor: "SYSTEM",
            message: !recipient ? "SMS recipient is unavailable" : "Invalid SMS action configuration",
          };
        }
        try {
          const result = await providers.sms.send({ to: recipient, message: config.message, idempotencyKey });
          return {
            success: result.success,
            allowAdvance: result.success,
            actionLabel: "SMS",
            actor: "SYSTEM",
            message: result.message ?? (result.success ? "SMS provider accepted the message" : "SMS provider rejected the message"),
            externalReference: result.externalReference,
          };
        } catch (error) {
          return {
            success: false,
            allowAdvance: false,
            actionLabel: "SMS",
            actor: "SYSTEM",
            message: error instanceof Error ? error.message : "SMS provider failed",
          };
        }
      }
      case RecoveryActionType.EMAIL: {
        const config = parseConfig<EmailActionConfig>(step.actionConfig);
        const recipient = creance.account?.client?.email;
        if (!config?.subject || !config.body || !recipient) {
          return {
            success: false,
            allowAdvance: false,
            actionLabel: "EMAIL",
            actor: "SYSTEM",
            message: !recipient ? "Email recipient is unavailable" : "Invalid EMAIL action configuration",
          };
        }
        try {
          const result = await providers.email.send({
            to: recipient,
            subject: config.subject,
            body: config.body,
            idempotencyKey,
          });
          return {
            success: result.success,
            allowAdvance: result.success,
            actionLabel: "EMAIL",
            actor: "SYSTEM",
            message: result.message ?? (result.success ? "Email provider accepted the message" : "Email provider rejected the message"),
            externalReference: result.externalReference,
          };
        } catch (error) {
          return {
            success: false,
            allowAdvance: false,
            actionLabel: "EMAIL",
            actor: "SYSTEM",
            message: error instanceof Error ? error.message : "Email provider failed",
          };
        }
      }
      case RecoveryActionType.REMINDER_CALL: {
        const config = parseConfig<ReminderCallActionConfig>(step.actionConfig);
        const recipient = creance.account?.phone;
        if (!config?.purpose || !recipient) {
          return {
            success: false,
            allowAdvance: false,
            actionLabel: "REMINDER_CALL",
            actor: "SYSTEM",
            message: !recipient ? "Call recipient is unavailable" : "Invalid REMINDER_CALL action configuration",
          };
        }
        try {
          const result = await providers.call.call({
            to: recipient,
            purpose: config.purpose,
            idempotencyKey,
          });
          return {
            success: result.success,
            allowAdvance: result.success,
            actionLabel: "REMINDER_CALL",
            actor: "SYSTEM",
            message: result.message ?? (result.success ? "Call provider accepted the reminder" : "Call provider rejected the reminder"),
            externalReference: result.externalReference,
          };
        } catch (error) {
          return {
            success: false,
            allowAdvance: false,
            actionLabel: "REMINDER_CALL",
            actor: "SYSTEM",
            message: error instanceof Error ? error.message : "Call provider failed",
          };
        }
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
});

export const RecoveryStepExecutor = createRecoveryStepExecutor(defaultRecoveryActionProviders);

const deriveActionLabel = (step: RecoveryStep): string => {
  const config = parseConfig<Record<string, unknown>>(step.actionConfig);
  return typeof config?.legacyActionLabel === "string" ? config.legacyActionLabel : "PLACEHOLDER";
};

const deriveActor = (step: RecoveryStep): string => {
  const config = parseConfig<Record<string, unknown>>(step.actionConfig);
  return typeof config?.legacyActor === "string" ? config.legacyActor : "BDC";
};
