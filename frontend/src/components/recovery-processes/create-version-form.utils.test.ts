import { describe, expect, test } from "vitest";
import type { RecoveryProcessVersion } from "@/types/recovery-process";
import {
  cloneLatestVersion,
  isCreateVersionFormValid,
  nextVersionNumber,
  toCreateVersionInput,
  validateCreateVersionForm,
} from "./create-version-form.utils";

const version = (versionNumber: number): RecoveryProcessVersion => ({
  id: `version-${versionNumber}`,
  recoveryProcessId: "process-1",
  versionNumber,
  isImmutable: versionNumber === 1,
  createdByUserId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  conditions: {
    type: "group",
    operator: "AND",
    children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: versionNumber }],
  },
  steps: [{
    id: `step-${versionNumber}`,
    recoveryProcessVersionId: `version-${versionNumber}`,
    stepIndex: 8,
    durationValue: versionNumber,
    durationUnit: "DAY",
    actionType: "PLACEHOLDER",
    actionConfig: { template: `v${versionNumber}` },
    createdAt: "2026-01-01T00:00:00.000Z",
  }],
});

describe("create version form utilities", () => {
  test("clones the latest version and computes the next number", () => {
    const versions = [version(2), version(1)];
    const clone = cloneLatestVersion(versions);
    expect(nextVersionNumber(versions)).toBe(3);
    expect(clone.conditions.children[0]).toMatchObject({ value: 2 });
    expect(clone.steps[0]).toMatchObject({ stepIndex: 0, durationValue: 2 });
  });

  test("creates deep clones instead of shared references", () => {
    const latest = version(2);
    const clone = cloneLatestVersion([latest]);
    expect(clone.conditions).not.toBe(latest.conditions);
    expect(clone.conditions.children[0]).not.toBe(latest.conditions.children[0]);
    expect(clone.steps[0]).not.toBe(latest.steps[0]);
    expect(clone.steps[0].actionConfig).not.toBe(latest.steps[0].actionConfig);
    clone.conditions.children[0] = { type: "condition", field: "AMOUNT", operator: ">=", value: 999 };
    expect(latest.conditions.children[0]).toMatchObject({ value: 2 });
  });

  test("submits only conditions and normalized steps", () => {
    const input = toCreateVersionInput(cloneLatestVersion([version(1)]));
    expect(Object.keys(input).sort()).toEqual(["conditions", "steps"]);
    expect(input.steps[0].stepIndex).toBe(0);
    expect(input).not.toHaveProperty("versionNumber");
    expect(input).not.toHaveProperty("isImmutable");
    expect(input).not.toHaveProperty("recoveryProcessId");
  });

  test("invalid conditions, empty steps, and invalid duration cannot submit", () => {
    const empty = cloneLatestVersion([version(1)]);
    empty.conditions.children = [];
    empty.steps = [];
    expect(isCreateVersionFormValid(validateCreateVersionForm(empty))).toBe(false);

    const invalidDuration = cloneLatestVersion([version(1)]);
    invalidDuration.steps[0].durationValue = 0;
    expect(isCreateVersionFormValid(validateCreateVersionForm(invalidDuration))).toBe(false);
  });
});
