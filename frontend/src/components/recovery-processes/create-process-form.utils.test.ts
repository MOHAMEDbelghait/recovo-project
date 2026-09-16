import { describe, expect, test } from "vitest";
import { createConditionGroup } from "./condition-builder.utils";
import {
  isCreateProcessFormValid,
  toCreateRecoveryProcessInput,
  validateCreateProcessForm,
  type CreateProcessFormValue,
} from "./create-process-form.utils";
import { createStep } from "./step-builder.utils";

const validForm = (overrides: Partial<CreateProcessFormValue> = {}): CreateProcessFormValue => ({
  name: "Standard recovery",
  description: "Description",
  priority: 0,
  conditions: {
    type: "group",
    operator: "AND",
    children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 1000 }],
  },
  steps: [createStep()],
  ...overrides,
});

describe("create recovery process form", () => {
  test("a new process starts with an empty root condition group", () => {
    expect(createConditionGroup()).toEqual({ type: "group", operator: "AND", children: [] });
    expect(validateCreateProcessForm(validForm({ conditions: createConditionGroup() })).conditions).not.toHaveLength(0);
  });

  test("accepts the form after a meaningful condition is entered", () => {
    expect(isCreateProcessFormValid(validateCreateProcessForm(validForm()))).toBe(true);
  });

  test("rejects a missing name", () => {
    expect(validateCreateProcessForm(validForm({ name: "   " })).name).toBe("required");
  });

  test("rejects an invalid priority", () => {
    expect(validateCreateProcessForm(validForm({ priority: -1 })).priority).toBe("invalid");
    expect(validateCreateProcessForm(validForm({ priority: 1.5 })).priority).toBe("invalid");
  });

  test("rejects invalid conditions", () => {
    const errors = validateCreateProcessForm(validForm({
      conditions: { type: "group", operator: "AND", children: [] },
    }));
    expect(errors.conditions).not.toHaveLength(0);
  });

  test("rejects empty steps", () => {
    expect(validateCreateProcessForm(validForm({ steps: [] })).emptySteps).toBe(true);
  });

  test("rejects invalid and non-integer duration", () => {
    expect(validateCreateProcessForm(validForm({ steps: [createStep({ durationValue: 0 })] })).steps).not.toHaveLength(0);
    expect(validateCreateProcessForm(validForm({ steps: [createStep({ durationValue: 1.5 })] })).steps).not.toHaveLength(0);
  });

  test("constructs only the backend creation payload and normalizes step indexes", () => {
    const input = toCreateRecoveryProcessInput(validForm({
      name: "  Standard recovery  ",
      description: "  ",
      priority: 4,
      steps: [createStep({ stepIndex: 9 }), createStep({ stepIndex: 12 })],
    }));

    expect(input).toEqual({
      name: "Standard recovery",
      description: null,
      priority: 4,
      conditions: validForm().conditions,
      steps: [
        expect.objectContaining({ stepIndex: 0, durationUnit: "DAY", actionType: "EMAIL", actionConfig: null }),
        expect.objectContaining({ stepIndex: 1, durationUnit: "DAY", actionType: "EMAIL", actionConfig: null }),
      ],
    });
    expect(input).not.toHaveProperty("status");
    expect(input).not.toHaveProperty("versionNumber");
  });
});
