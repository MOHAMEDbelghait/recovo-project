import { AppDataSource } from "../config/data-source.js";
import { env } from "../config/env.js";
import { pinExistingCreances } from "../modules/recovery-processes/recovery-process-pin-existing-creances.service.js";

const table = (rows: Array<[string, string | number]>): string =>
  rows.map(([k, v]) => `${k.padEnd(40)} ${String(v)}`).join("\n");

const printReport = (title: string, report: Awaited<ReturnType<typeof pinExistingCreances>>): void => {
  console.log(`\n# ${title}`);
  console.log(`Mode: ${report.mode}`);
  console.log("\n## Before state");
  console.log(table([
    ["Total créances", report.before.total],
    ["Active créances", report.before.active],
    ["Terminal créances", report.before.terminal],
    ["Pinned créances", report.before.pinned],
    ["Unpinned créances", report.before.unpinned],
    ["With relanceStepIndex", report.before.withStepIndex],
    ["Recovery step execution count", report.before.stepExecutionCount],
  ]));

  console.log("\n## Classification");
  console.log(table([
    ["Total eligible active unpinned", report.classification.total],
    ["MATCHED_UNIQUE", report.classification.matchedUnique],
    ["NO_MATCH", report.classification.noMatch],
    ["AMBIGUOUS", report.classification.ambiguous],
    ["INSUFFICIENT_DATA", report.classification.insufficientData],
  ]));

  console.log("\n## Assignment summary");
  console.log(table([
    ["Eligible to pin", report.eligible],
    ["Skipped", report.skipped],
    ["Newly pinned", report.after.pinned - report.before.pinned],
  ]));

  console.log("\n## Process/version distribution");
  const distribution = new Map<string, number>();
  for (const a of report.assignments) {
    const key = `${a.processName} / Version ${a.versionNumber} / priority ${a.priority}`;
    distribution.set(key, (distribution.get(key) ?? 0) + 1);
  }
  for (const [key, count] of [...distribution.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`- ${key}: ${count}`);
  }

  console.log("\n## After state");
  console.log(table([
    ["Total créances", report.after.total],
    ["Active créances", report.after.active],
    ["Terminal créances", report.after.terminal],
    ["Pinned créances", report.after.pinned],
    ["Unpinned créances", report.after.unpinned],
    ["With relanceStepIndex", report.after.withStepIndex],
    ["Recovery step execution count", report.after.stepExecutionCount],
  ]));

  console.log("\n## Invariants");
  for (const [k, v] of Object.entries(report.invariants)) {
    console.log(`- ${k}: ${v ? "PASS" : "FAIL"}`);
  }
};

const main = async () => {
  if (env.NODE_ENV !== "development") {
    throw new Error("RECOVERY PROCESS PIN is restricted to NODE_ENV=development");
  }

  const confirm = process.env.RECOVERY_PROCESS_PIN_CONFIRM === "true";

  await AppDataSource.initialize();
  try {
    const dryRun = await pinExistingCreances({ commit: false });
    printReport("Dry-run classification (no writes)", dryRun);

    const safety =
      dryRun.invariants.everyEligibleMatched &&
      dryRun.invariants.everyVersionHasSteps &&
      dryRun.invariants.everyVersionActive &&
      dryRun.classification.noMatch === 0 &&
      dryRun.classification.ambiguous === 0 &&
      dryRun.classification.insufficientData === 0;

    if (!safety) {
      throw new Error("PIN SAFETY CHECK FAILED: aborting before any write");
    }

    if (!confirm) {
      console.log("\nDry-run passed. Set RECOVERY_PROCESS_PIN_CONFIRM=true to commit the pinning.");
      return;
    }

    const committed = await pinExistingCreances({ commit: true });
    printReport("Committed pinning", committed);

    if (
      !committed.invariants.everyPinnedStepIndexIsZero ||
      !committed.invariants.noTerminalCreancePinned ||
      !committed.invariants.pinCountEqualsEligible
    ) {
      throw new Error("PIN INVARIANT CHECK FAILED after commit");
    }
  } finally {
    await AppDataSource.destroy();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
