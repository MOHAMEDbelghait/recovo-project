import { describe, expect, test } from "vitest";
import { RecoveryActionType } from "../constants/recoveryProcess.js";
import { Creance } from "../entities/Creance.js";
import { RecoveryStepExecutor } from "../modules/recovery-processes/recovery-step-executor.js";

const baseStep = {
  id: "step-1",
  stepIndex: 0,
  durationValue: 1,
  durationUnit: "DAY",
  actionType: RecoveryActionType.PLACEHOLDER,
  actionConfig: null,
};

const baseCreance = Object.assign(new Creance(), {
  id: "creance-1",
  account: {
    phone: "+213555000000",
    client: { email: "customer@example.test" },
  },
});

const context = (step = baseStep) => ({
  creance: baseCreance,
  step,
  versionId: "ver-1",
  now: new Date(),
  idempotencyKey: "creance-1:ver-1:step-1:2026-01-01",
});

describe("RecoveryStepExecutor", () => {
  test("PLACEHOLDER preserves deterministic would-have-sent behavior", async () => {
    const result = await RecoveryStepExecutor.execute(context());
    expect(result.success).toBe(true);
    expect(result.allowAdvance).toBe(true);
    expect(result.actionLabel).toBe("Legacy action");
    expect(result.actor).toBe("BDC");
    expect(result.message).toContain("would execute");
    expect(result.message).toContain("nothing transmitted");
  });

  test("reads legacy action label and actor from PLACEHOLDER config", async () => {
    const result = await RecoveryStepExecutor.execute(context({
      ...baseStep,
      actionConfig: JSON.stringify({ legacyActionLabel: "REMINDER_SMS", legacyActor: "ANEP" }),
    }));
    expect(result.actionLabel).toBe("REMINDER_SMS");
    expect(result.actor).toBe("ANEP");
  });

  test.each([
    RecoveryActionType.EMAIL,
    RecoveryActionType.CALL,
    RecoveryActionType.SMS,
    RecoveryActionType.REMINDER_LETTER,
    RecoveryActionType.AMICABLE_RECOVERY,
    RecoveryActionType.FORMAL_NOTICE,
    RecoveryActionType.LEGAL_ACTION,
  ])("%s action succeeds and allows advancement without external provider", async (actionType) => {
    const result = await RecoveryStepExecutor.execute(context({
      ...baseStep,
      actionType,
      actionConfig: null,
    }));
    expect(result).toMatchObject({
      success: true,
      allowAdvance: true,
      actionLabel: expect.any(String),
      actor: "SYSTEM",
    });
  });

  test("unknown action types fail closed", async () => {
    const result = await RecoveryStepExecutor.execute(context({
      ...baseStep,
      actionType: "UNKNOWN" as RecoveryActionType,
    }));
    expect(result.success).toBe(false);
    expect(result.allowAdvance).toBe(false);
  });
});
