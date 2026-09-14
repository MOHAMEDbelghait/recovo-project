import { describe, expect, test } from "vitest";
import { LEGACY_RECOVERY_PROCESS_DEFINITIONS } from "../constants/legacyRecoveryProcesses.js";
import { DEFAULT_RECOVERY_VERSION_IDS, DEFAULT_RECOVERY_VERSION_STEPS } from "../constants/defaultRecoveryProcess.js";
import { RecoveryProcessStatus } from "../constants/recoveryProcess.js";
import { RecoveryProcessInputSchema } from "../modules/recovery-processes/recovery-processes.types.js";
import { classifyRecoveryProcessVersion } from "../modules/recovery-processes/recovery-processes.selector.js";
import type { RecoveryProcess } from "../entities/RecoveryProcess.js";

const processes = LEGACY_RECOVERY_PROCESS_DEFINITIONS.map((definition, index) => ({
  id: `process-${index}`,
  name: definition.name,
  description: definition.description ?? null,
  status: RecoveryProcessStatus.ACTIVE,
  priority: definition.priority,
  createdByUserId: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  versions: [{
    id: `version-${index}`,
    recoveryProcessId: `process-${index}`,
    versionNumber: 1,
    conditions: JSON.stringify(definition.conditions),
  }],
})) as RecoveryProcess[];

describe("legacy Recovery Process definitions", () => {
  test("represent all four tracks with valid Version 1 inputs and preserved order", () => {
    expect(LEGACY_RECOVERY_PROCESS_DEFINITIONS.map(({ legacyTrackId, name, priority }) => ({ legacyTrackId, name, priority }))).toEqual([
      { legacyTrackId: "TRACK_A", name: "Track A", priority: 0 },
      { legacyTrackId: "TRACK_B", name: "Track B", priority: 1 },
      { legacyTrackId: "TRACK_C", name: "Track C", priority: 2 },
      { legacyTrackId: "TRACK_D", name: "Track D", priority: 3 },
    ]);
    for (const definition of LEGACY_RECOVERY_PROCESS_DEFINITIONS) {
      expect(() => RecoveryProcessInputSchema.parse(definition)).not.toThrow();
      expect(definition.steps.every((step, index) => step.stepIndex === index)).toBe(true);
      expect(definition.steps.every((step) => step.durationValue > 0 && step.durationUnit === "DAY")).toBe(true);
      expect(definition.steps.every((step) => step.actionType === "PLACEHOLDER")).toBe(true);
    }
  });

  test("converts cumulative legacy day thresholds into relative step durations", () => {
    expect(LEGACY_RECOVERY_PROCESS_DEFINITIONS.map(({ steps }) => steps.map(({ durationValue }) => durationValue))).toEqual([
      [1, 2, 27, 15, 15, 60, 20, 10],
      [1, 2, 12, 15, 15, 105],
      [1, 2, 12, 15, 15, 105],
      [1, 59, 60, 30],
    ]);
  });

  test.each([
    [250_000, false, "Track A"],
    [50_000, true, "Track B"],
    [10_000, true, "Track C"],
    [10_000, false, "Track D"],
  ] as const)("amount %s / phone %s selects %s", (amount, accountHasPhone, expectedName) => {
    const result = classifyRecoveryProcessVersion({
      amount,
      unpaidInvoiceCount: 2,
      customerType: "INDIVIDUAL",
      accountHasPhone,
    }, processes);
    expect(result.classification).toBe("MATCHED_UNIQUE");
    if (result.classification === "MATCHED_UNIQUE") expect(result.match.process.name).toBe(expectedName);
  });

  test("preserves every recovered legacy action label and actor in actionConfig", () => {
    const labels = LEGACY_RECOVERY_PROCESS_DEFINITIONS.flatMap(({ steps }) =>
      steps.map(({ actionConfig }) => [actionConfig?.legacyActionLabel, actionConfig?.legacyActor]));
    expect(labels).toContainEqual(["REMINDER_SMS", "BDC"]);
    expect(labels).toContainEqual(["REMINDER_MAIL_CALL", "BDC"]);
    expect(labels).toContainEqual(["LEGAL_ACTION", "LAWYER"]);
    expect(labels).toContainEqual(["REFRESH_CONTACT_LIST", "BDC"]);
  });

  test("reproduces exact legacy cumulative schedule after interval conversion", () => {
    for (const definition of LEGACY_RECOVERY_PROCESS_DEFINITIONS) {
      const versionId = DEFAULT_RECOVERY_VERSION_IDS[definition.legacyTrackId];
      const legacy = DEFAULT_RECOVERY_VERSION_STEPS[versionId];
      let cumulative = 0;
      for (let i = 0; i < definition.steps.length; i += 1) {
        cumulative += definition.steps[i].durationValue;
        expect(cumulative).toBe(legacy[i].daysSinceCreation);
      }
    }
  });

  test.each([
    [0, false, "Track D"],
    [0, true, "Track C"],
    [299.99, false, "Track D"],
    [299.99, true, "Track C"],
    [29_999.99, false, "Track D"],
    [29_999.99, true, "Track C"],
    [30_000, false, "Track B"],
    [30_000, true, "Track B"],
    [199_999.99, false, "Track B"],
    [199_999.99, true, "Track B"],
    [200_000, false, "Track A"],
    [200_000, true, "Track A"],
    [300_000, false, "Track A"],
    [300_000, true, "Track A"],
  ] as const)("amount %s / phone %s selects %s", (amount, accountHasPhone, expectedName) => {
    const result = classifyRecoveryProcessVersion({
      amount,
      unpaidInvoiceCount: 2,
      customerType: "INDIVIDUAL",
      accountHasPhone,
    }, processes);
    expect(result.classification).toBe("MATCHED_UNIQUE");
    if (result.classification === "MATCHED_UNIQUE") expect(result.match.process.name).toBe(expectedName);
  });
});
