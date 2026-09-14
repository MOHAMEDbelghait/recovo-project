import { describe, it, expect } from "vitest";
import {
  addStep,
  areStepsValid,
  createStep,
  moveStepDown,
  moveStepUp,
  removeStep,
  reindexSteps,
  stepsToInput,
  validateSteps,
} from "./step-builder.utils";
import type { RecoveryProcessStep } from "@/types/recovery-process";

const makeStep = (overrides: Partial<RecoveryProcessStep> = {}): RecoveryProcessStep => ({
  id: `step-${overrides.stepIndex ?? 0}`,
  recoveryProcessVersionId: "ver-1",
  stepIndex: overrides.stepIndex ?? 0,
  durationValue: overrides.durationValue ?? 1,
  durationUnit: "DAY",
  actionType: "PLACEHOLDER",
  actionConfig: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("step builder utilities", () => {
  describe("createStep", () => {
    it("creates a step with safe defaults", () => {
      const step = createStep();
      expect(step.durationValue).toBe(1);
      expect(step.durationUnit).toBe("DAY");
      expect(step.actionType).toBe("PLACEHOLDER");
      expect(step.actionConfig).toBeNull();
      expect(step.stepIndex).toBe(0);
    });
  });

  describe("reindexSteps", () => {
    it("makes step indexes contiguous after reordering", () => {
      const steps = [makeStep({ stepIndex: 5 }), makeStep({ stepIndex: 3 }), makeStep({ stepIndex: 9 })];
      const next = reindexSteps(steps);
      expect(next.map((s) => s.stepIndex)).toEqual([0, 1, 2]);
    });
  });

  describe("addStep", () => {
    it("appends a step with next index", () => {
      const steps = [makeStep()];
      const next = addStep(steps);
      expect(next).toHaveLength(2);
      expect(next[1].stepIndex).toBe(1);
      expect(next[1].durationValue).toBe(1);
    });
  });

  describe("removeStep", () => {
    it("removes a step and reindexes", () => {
      const steps = [makeStep({ stepIndex: 0 }), makeStep({ stepIndex: 1 }), makeStep({ stepIndex: 2 })];
      const next = removeStep(steps, 1);
      expect(next).toHaveLength(2);
      expect(next[0].stepIndex).toBe(0);
      expect(next[1].stepIndex).toBe(1);
    });
  });

  describe("moveStepUp", () => {
    it("swaps a step with the previous one", () => {
      const steps = [
        makeStep({ stepIndex: 0, durationValue: 1 }),
        makeStep({ stepIndex: 1, durationValue: 2 }),
        makeStep({ stepIndex: 2, durationValue: 3 }),
      ];
      const next = moveStepUp(steps, 1);
      expect(next[0].durationValue).toBe(2);
      expect(next[1].durationValue).toBe(1);
      expect(next[2].durationValue).toBe(3);
      expect(next.map((s) => s.stepIndex)).toEqual([0, 1, 2]);
    });

    it("does nothing when moving the first step up", () => {
      const steps = [makeStep({ durationValue: 1 }), makeStep({ durationValue: 2 })];
      const next = moveStepUp(steps, 0);
      expect(next[0].durationValue).toBe(1);
      expect(next[1].durationValue).toBe(2);
    });
  });

  describe("moveStepDown", () => {
    it("swaps a step with the next one", () => {
      const steps = [
        makeStep({ stepIndex: 0, durationValue: 1 }),
        makeStep({ stepIndex: 1, durationValue: 2 }),
        makeStep({ stepIndex: 2, durationValue: 3 }),
      ];
      const next = moveStepDown(steps, 1);
      expect(next[0].durationValue).toBe(1);
      expect(next[1].durationValue).toBe(3);
      expect(next[2].durationValue).toBe(2);
      expect(next.map((s) => s.stepIndex)).toEqual([0, 1, 2]);
    });

    it("does nothing when moving the last step down", () => {
      const steps = [makeStep({ durationValue: 1 }), makeStep({ durationValue: 2 })];
      const next = moveStepDown(steps, 1);
      expect(next[0].durationValue).toBe(1);
      expect(next[1].durationValue).toBe(2);
    });
  });

  describe("validateSteps", () => {
    it("accepts valid steps", () => {
      const steps = [makeStep({ durationValue: 5 }), makeStep({ durationValue: 10 })];
      expect(validateSteps(steps)).toEqual([]);
      expect(areStepsValid(steps)).toBe(true);
    });

    it("rejects zero duration", () => {
      const steps = [makeStep({ durationValue: 0 })];
      const errors = validateSteps(steps);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toBe("invalidDuration");
    });

    it("rejects negative duration", () => {
      const steps = [makeStep({ durationValue: -1 })];
      const errors = validateSteps(steps);
      expect(errors[0].message).toBe("invalidDuration");
    });

    it("rejects NaN duration", () => {
      const steps = [makeStep({ durationValue: NaN })];
      const errors = validateSteps(steps);
      expect(errors[0].message).toBe("invalidDuration");
    });

    it("rejects an invalid action type", () => {
      const steps = [makeStep({ actionType: "UNKNOWN" as "PLACEHOLDER" })];
      const errors = validateSteps(steps);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toBe("invalidAction");
    });

    it("rejects an invalid duration unit", () => {
      const steps = [makeStep({ durationUnit: "WEEK" as "DAY" })];
      const errors = validateSteps(steps);
      expect(errors[0].message).toBe("invalidUnit");
    });

    it.each([
      ["SMS", { message: "Payment reminder" }],
      ["EMAIL", { subject: "Payment reminder", body: "Please review your balance" }],
      ["REMINDER_CALL", { purpose: "Payment reminder" }],
    ] as const)("accepts valid %s configuration", (actionType, actionConfig) => {
      expect(validateSteps([makeStep({ actionType, actionConfig })])).toEqual([]);
    });

    it("rejects missing configuration and recipient fields", () => {
      expect(validateSteps([makeStep({ actionType: "SMS", actionConfig: null })]))
        .toContainEqual({ index: 0, message: "invalidConfig" });
      expect(validateSteps([makeStep({
        actionType: "EMAIL",
        actionConfig: { subject: "Subject", body: "Body", recipient: "hidden@example.test" },
      })])).toContainEqual({ index: 0, message: "invalidConfig" });
      expect(validateSteps([makeStep({
        actionType: "REMINDER_CALL",
        actionConfig: { purpose: "Reminder", phone: "+213000" },
      })])).toContainEqual({ index: 0, message: "invalidConfig" });
    });
  });

  describe("stepsToInput", () => {
    it("produces the backend save payload with contiguous indexes", () => {
      const steps = [
        makeStep({ stepIndex: 7, durationValue: 2 }),
        makeStep({ stepIndex: 3, durationValue: 5 }),
      ];
      const input = stepsToInput(steps);
      expect(input).toHaveLength(2);
      expect(input[0].stepIndex).toBe(0);
      expect(input[1].stepIndex).toBe(1);
      expect(input[0].durationValue).toBe(2);
      expect(input[1].durationValue).toBe(5);
      expect(input[0].durationUnit).toBe("DAY");
      expect(input[0].actionType).toBe("PLACEHOLDER");
    });

    it("preserves actionConfig", () => {
      const steps = [makeStep({ actionConfig: { label: "Custom" } })];
      const input = stepsToInput(steps);
      expect(input[0].actionConfig).toEqual({ label: "Custom" });
    });
  });
});
