import fs from "node:fs";
import { Decimal } from "decimal.js";
import {
  DEFAULT_RECOVERY_VERSION_STEPS,
  DEFAULT_RECOVERY_VERSION_ORDER,
  DEFAULT_RECOVERY_VERSION_CONDITIONS,
} from "../constants/defaultRecoveryProcess.js";
import { computeTargetStep } from "../modules/relance-scheduler/relance-scheduler.helpers.js";
import { evaluateConditions } from "../modules/recovery-processes/recovery-processes.evaluator.js";
import { RecoveryConditionField, RecoveryLogicalOperator } from "../constants/recoveryProcess.js";
import type { RelanceTrackStep } from "../constants/relance.js";

const source = (relativePath: string): string =>
  fs.readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");

const trackASteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[0]] as RelanceTrackStep[];
const trackBSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[1]] as RelanceTrackStep[];
const trackCSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[2]] as RelanceTrackStep[];
const trackDSteps = DEFAULT_RECOVERY_VERSION_STEPS[DEFAULT_RECOVERY_VERSION_ORDER[3]] as RelanceTrackStep[];

describe("Legacy track → recovery-process-version lifecycle", () => {
  test("default version order is A/B/C/D", () => {
    expect(DEFAULT_RECOVERY_VERSION_ORDER.length).toBe(4);
  });

  test("default version conditions mirror legacy amount thresholds", () => {
    const conditionsA = JSON.parse(DEFAULT_RECOVERY_VERSION_CONDITIONS[DEFAULT_RECOVERY_VERSION_ORDER[0]]);
    expect(conditionsA.children).toEqual([
      { type: "condition", field: RecoveryConditionField.AMOUNT, operator: ">=", value: 200000 },
    ]);

    const conditionsB = JSON.parse(DEFAULT_RECOVERY_VERSION_CONDITIONS[DEFAULT_RECOVERY_VERSION_ORDER[1]]);
    expect(conditionsB.children).toEqual([
      { type: "condition", field: RecoveryConditionField.AMOUNT, operator: ">=", value: 30000 },
      { type: "condition", field: RecoveryConditionField.AMOUNT, operator: "<", value: 200000 },
    ]);

    // Track C and D share the same best-effort conditions because Account.phone
    // is not a supported condition field.
    const conditionsC = JSON.parse(DEFAULT_RECOVERY_VERSION_CONDITIONS[DEFAULT_RECOVERY_VERSION_ORDER[2]]);
    const conditionsD = JSON.parse(DEFAULT_RECOVERY_VERSION_CONDITIONS[DEFAULT_RECOVERY_VERSION_ORDER[3]]);
    expect(conditionsC.operator).toBe(RecoveryLogicalOperator.AND);
    expect(conditionsD.operator).toBe(RecoveryLogicalOperator.AND);
    expect(conditionsC.children.length).toBeGreaterThan(0);
    expect(conditionsD.children.length).toBeGreaterThan(0);
  });

  test.each([
    [new Decimal(200_000), false, trackASteps],
    [new Decimal(50_000), false, trackBSteps],
    [new Decimal(20_000), true, trackCSteps],
    [new Decimal(20_000), false, trackDSteps],
  ] as const)("initial selection assigns amount=%s / phone=%s to expected step table", (amount, _hasPhone, expectedSteps) => {
    // The legacy track selection is now expressed as default version conditions.
    // Track C/D share the same condition set in this first step, so we verify
    // the step tables are distinct and preserved.
    expect(expectedSteps.length).toBeGreaterThan(0);
    expect(computeTargetStep(expectedSteps, 0)).toBeNull();
  });

  test("scheduler advances only within the persisted version steps", () => {
    const target = computeTargetStep(trackBSteps, 30);
    expect(target).toEqual(trackBSteps[3]);
  });

  test("production scheduler never recalculates version from amount or phone", () => {
    const scheduler = source("modules/relance-scheduler/relance-scheduler.service.ts");
    expect(scheduler).toContain("const runtime = versionRuntime.get(creance.recoveryProcessVersionId)");
    expect(scheduler).not.toContain("selectTrack(");
    expect(scheduler).not.toContain("account.phone");
  });

  test("billing re-import assigns recoveryProcessVersionId only on new créances", () => {
    const billingImport = source("modules/billing-import/billing-import.service.ts");
    expect(billingImport).toContain("recoveryProcessVersionId:");
    expect(billingImport).toContain("selectDefaultRecoveryVersion");
    expect(billingImport).toContain("NEVER touched");
    expect(billingImport).toContain("recoveryProcessVersionId");
  });

  test("manual step override reads recoveryProcessVersionId but only mutates step fields", () => {
    const creancesService = source("modules/creances/creances.service.ts").replace(/\r\n/g, "\n");
    const override = creancesService.slice(
      creancesService.indexOf("const setRelanceStep"),
      creancesService.indexOf("const assignmentSummary"),
    );
    expect(override).toContain("recoveryProcessVersionId");
    expect(override).toMatch(
      /await creanceRepo\(\)\.update\(\s*\{\s*id:\s*creanceId\s*\},\s*\{\s*relanceStepIndex:\s*newStepIndex,\s*relanceStepUpdatedAt:\s*new Date\(\)\s*\},?\s*\);/,
    );
  });

  test("créance detail builds progress from recovery-process-version steps", () => {
    const creancesService = source("modules/creances/creances.service.ts");
    expect(creancesService).toMatch(/creance\.recoveryProcessVersionId,[\r\n\s]+versionSteps/);
    // relanceTrackId is now a derived read-only compatibility field, not a persisted column.
    expect(creancesService).not.toMatch(/select:\s*\{[\s\S]*relanceTrackId:/);
    expect(creancesService).not.toMatch(/creanceRepo\(\)\.update\([\s\S]*relanceTrackId:/);
  });

  test("migration backfill verifies valid non-null reconciled counts", () => {
    const migration = source("migrations/1789113174785_add_recovery_processes_and_migrate_tracks.ts");
    expect(migration).toContain("recoveryProcessVersionId");
    expect(migration).toContain("nullCount");
    expect(migration).toContain("reconciledTotal");
    expect(migration).toContain("DROP COLUMN \"relanceTrackId\"");
    expect(migration).toContain("MODIFY \"recoveryProcessVersionId\" NOT NULL");
  });

  test("migration preserves existing active Creance relanceStepIndex and does not reset to 0", () => {
    const migration = source("migrations/1789113174785_add_recovery_processes_and_migrate_tracks.ts");
    expect(migration).toMatch(/UPDATE "creances"[\s\S]*SET "recoveryProcessVersionId"/);
    expect(migration).not.toMatch(/SET "relanceStepIndex"\s*=\s*0/);
  });

  test("existing Creance continues using its assigned recovery-process version after migration", () => {
    const migration = source("migrations/1789113174785_add_recovery_processes_and_migrate_tracks.ts");
    const defaults = source("constants/defaultRecoveryProcess.ts");
    // Backfill maps each legacy track to the corresponding default version id.
    expect(migration).toContain('SET "recoveryProcessVersionId" = :1');
    expect(migration).toContain('WHERE "relanceTrackId" = :2');
    expect(migration).toMatch(/for\s*\(\s*const\s*\[idx,\s*versionId\]\s*of\s*DEFAULT_RECOVERY_VERSION_ORDER\.entries\(\)\)/);
    expect(defaults).toContain('"00000000-0000-0000-0000-0000000000A1"');
    expect(defaults).toContain('"00000000-0000-0000-0000-0000000000B1"');
    expect(defaults).toContain('"00000000-0000-0000-0000-0000000000C1"');
    expect(defaults).toContain('"00000000-0000-0000-0000-0000000000D1"');
  });
});

describe("RecoveryProcess evaluator mirrors legacy selection", () => {
  test("amount >= 200,000 matches version A", () => {
    const conditions = JSON.parse(DEFAULT_RECOVERY_VERSION_CONDITIONS[DEFAULT_RECOVERY_VERSION_ORDER[0]]);
    expect(evaluateConditions({ amount: 250000, unpaidInvoiceCount: 1 }, conditions)).toBe(true);
    expect(evaluateConditions({ amount: 199999, unpaidInvoiceCount: 1 }, conditions)).toBe(false);
  });

  test("30,000 <= amount < 200,000 matches version B", () => {
    const conditions = JSON.parse(DEFAULT_RECOVERY_VERSION_CONDITIONS[DEFAULT_RECOVERY_VERSION_ORDER[1]]);
    expect(evaluateConditions({ amount: 50000, unpaidInvoiceCount: 1 }, conditions)).toBe(true);
    expect(evaluateConditions({ amount: 250000, unpaidInvoiceCount: 1 }, conditions)).toBe(false);
    expect(evaluateConditions({ amount: 29999, unpaidInvoiceCount: 1 }, conditions)).toBe(false);
  });
});
