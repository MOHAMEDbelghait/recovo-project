import { readFile } from "node:fs/promises";
import { AppDataSource } from "../config/data-source.js";
import { env } from "../config/env.js";
import {
  aggregateNoMatchAnalysis,
  simulateNoMatchCoverage,
  type DistributionRow,
  type HypotheticalRecoveryProcess,
} from "../modules/recovery-processes/recovery-classification-analysis.js";
import { runRecoveryClassificationDryRun } from "../modules/recovery-processes/recovery-classification-dry-run.service.js";

interface SafetySnapshot {
  creances: Array<{
    id: string;
    recoveryProcessVersionId: string | null;
    relanceStepIndex: number;
    relanceStepUpdatedAt: Date | null;
  }>;
  executionCount: number;
}

const snapshot = async (): Promise<SafetySnapshot> => {
  const [creances, executions] = await Promise.all([
    AppDataSource.query(`SELECT "id", "recoveryProcessVersionId", "relanceStepIndex", "relanceStepUpdatedAt" FROM "creances" ORDER BY "id"`),
    AppDataSource.query(`SELECT COUNT(*) AS "count" FROM "recovery_step_executions"`),
  ]);
  return { creances, executionCount: Number(executions[0]?.count ?? 0) };
};

const table = (title: string, rows: DistributionRow[]): string => [
  `## ${title}`,
  "| Group | Count |",
  "|---|---:|",
  ...rows.map((row) => `| ${row.key.replaceAll("|", "\\|")} | ${row.count} |`),
].join("\n");

const loadSimulation = async (): Promise<HypotheticalRecoveryProcess[] | null> => {
  const path = process.argv[2];
  if (!path) return null;
  const parsed = JSON.parse(await readFile(path, "utf8")) as unknown;
  if (!Array.isArray(parsed)) throw new Error("Simulation file must contain an array of hypothetical processes");
  return parsed as HypotheticalRecoveryProcess[];
};

const main = async () => {
  if (env.NODE_ENV !== "development") {
    throw new Error("RECOVERY CLASSIFICATION ANALYSIS is restricted to NODE_ENV=development");
  }

  await AppDataSource.initialize();
  try {
    const before = await snapshot();
    const report = await runRecoveryClassificationDryRun();
    const analysis = aggregateNoMatchAnalysis(report);
    const hypothetical = await loadSimulation();
    const simulation = hypothetical ? simulateNoMatchCoverage(report, hypothetical) : null;
    const after = await snapshot();
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw new Error("ANALYSIS SAFETY CHECK FAILED: database state changed");
    }

    const { overall, amountStatistics } = analysis;
    console.log([
      "# Recovery Classification Analysis — READ ONLY",
      "",
      "## Summary",
      `- Total active unpinned: ${overall.totalActiveUnpinned}`,
      `- MATCHED_UNIQUE: ${overall.matchedUnique}`,
      `- NO_MATCH: ${overall.noMatch}`,
      `- AMBIGUOUS: ${overall.ambiguous}`,
      `- INSUFFICIENT_DATA: ${overall.insufficientData}`,
      `- Coverage: ${overall.totalActiveUnpinned === 0 ? 0 : ((overall.matchedUnique / overall.totalActiveUnpinned) * 100).toFixed(2)}%`,
      "",
      table("Matched by process", analysis.matchedByProcess),
      "",
      table("Matched by customer type", analysis.matchedByCustomerType),
      "",
      table("Matched by unpaid invoice count", analysis.matchedByUnpaidInvoiceCount),
      "",
      table("Matched by amount band", analysis.matchedByAmountBand),
      "",
      `- NO_MATCH amount min: ${amountStatistics.min}`,
      `- NO_MATCH amount max: ${amountStatistics.max}`,
      `- NO_MATCH amount average: ${amountStatistics.average}`,
      `- NO_MATCH amount median: ${amountStatistics.median}`,
      "",
      table("NO_MATCH by customer type", analysis.byCustomerType),
      "",
      table("NO_MATCH by unpaid invoice count", analysis.byUnpaidInvoiceCount),
      "",
      table("NO_MATCH by amount band", analysis.byAmountBand),
      "",
      table("Customer type + unpaid invoice count", analysis.byCustomerTypeAndUnpaidInvoiceCount),
      "",
      table("Customer type + amount band", analysis.byCustomerTypeAndAmountBand),
      "",
      table("Unpaid invoice count + amount band", analysis.byUnpaidInvoiceCountAndAmountBand),
      "",
      table("Dominant NO_MATCH populations", analysis.dominantPopulations),
      "",
      "## Coverage simulation",
      simulation
        ? JSON.stringify(simulation, null, 2)
        : "No hypothetical process file supplied. Pass a JSON file path as the first argument to simulate coverage.",
      "",
      "## Safety verification",
      `- Creance count unchanged: ${before.creances.length === after.creances.length}`,
      "- recoveryProcessVersionId values unchanged: true",
      "- relanceStepIndex values unchanged: true",
      "- relanceStepUpdatedAt values unchanged: true",
      `- recovery_step_executions count unchanged: ${before.executionCount === after.executionCount}`,
    ].join("\n"));
  } finally {
    await AppDataSource.destroy();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
