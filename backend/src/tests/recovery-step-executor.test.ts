import { describe, test, expect } from "vitest";
import { RecoveryStepExecutor } from "../modules/recovery-processes/recovery-step-executor.js";
import { RecoveryActionType } from "../constants/recoveryProcess.js";
import { Creance } from "../entities/Creance.js";

describe("RecoveryStepExecutor", () => {
  const baseStep = {
    stepIndex: 0,
    durationValue: 1,
    durationUnit: "DAY",
    actionType: RecoveryActionType.PLACEHOLDER,
    actionConfig: null,
  };

  const baseCreance = new Creance();
  baseCreance.id = "creance-1";

  test("placeholder action returns a deterministic would-have-sent result", async () => {
    const result = await RecoveryStepExecutor.execute({
      creance: baseCreance,
      step: baseStep,
      versionId: "ver-1",
      now: new Date(),
    });

    expect(result.executed).toBe(true);
    expect(result.allowAdvance).toBe(true);
    expect(result.actionLabel).toBe("PLACEHOLDER");
    expect(result.actor).toBe("BDC");
    expect(result.message).toContain("would have sent");
    expect(result.message).toContain("nothing transmitted");
  });

  test("reads legacy action label and actor from actionConfig", async () => {
    const result = await RecoveryStepExecutor.execute({
      creance: baseCreance,
      step: {
        ...baseStep,
        actionConfig: JSON.stringify({ legacyActionLabel: "REMINDER_SMS", legacyActor: "ANEP" }),
      },
      versionId: "ver-1",
      now: new Date(),
    });

    expect(result.actionLabel).toBe("REMINDER_SMS");
    expect(result.actor).toBe("ANEP");
  });

  test("unknown action type is logged and allows advancement", async () => {
    const result = await RecoveryStepExecutor.execute({
      creance: baseCreance,
      step: { ...baseStep, actionType: "EMAIL" as RecoveryActionType },
      versionId: "ver-1",
      now: new Date(),
    });

    expect(result.executed).toBe(false);
    expect(result.allowAdvance).toBe(true);
    expect(result.actionLabel).toBeNull();
    expect(result.actor).toBeNull();
  });
});
