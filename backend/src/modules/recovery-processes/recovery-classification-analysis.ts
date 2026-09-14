import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import type { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import type { RecoveryClassificationDryRunReport } from "./recovery-classification-dry-run.service.js";
import { classifyRecoveryProcessVersion } from "./recovery-processes.selector.js";

export const AMOUNT_BANDS = [
  "0–4,999",
  "5,000–9,999",
  "10,000–24,999",
  "25,000–49,999",
  "50,000–99,999",
  "100,000+",
] as const;
export type AmountBand = (typeof AMOUNT_BANDS)[number];

export interface DistributionRow {
  key: string;
  count: number;
}

export interface RecoveryNoMatchAnalysis {
  overall: {
    totalActiveUnpinned: number;
    matchedUnique: number;
    noMatch: number;
    ambiguous: number;
    insufficientData: number;
  };
  amountStatistics: { min: number | null; max: number | null; average: number | null; median: number | null };
  matchedByProcess: DistributionRow[];
  matchedByCustomerType: DistributionRow[];
  matchedByUnpaidInvoiceCount: DistributionRow[];
  matchedByAmountBand: DistributionRow[];
  byCustomerType: DistributionRow[];
  byUnpaidInvoiceCount: DistributionRow[];
  byAmountBand: DistributionRow[];
  byCustomerTypeAndUnpaidInvoiceCount: DistributionRow[];
  byCustomerTypeAndAmountBand: DistributionRow[];
  byUnpaidInvoiceCountAndAmountBand: DistributionRow[];
  dominantPopulations: DistributionRow[];
}

export interface HypotheticalRecoveryProcess {
  id: string;
  name: string;
  priority: number;
  status?: "ACTIVE" | "INACTIVE";
  versions: Array<{ id: string; versionNumber: number; conditions: unknown }>;
}

export interface CoverageSimulation {
  inputNoMatch: number;
  matchedUnique: number;
  noMatch: number;
  ambiguous: number;
  wins: Array<{
    creanceId: string;
    processId: string;
    processName: string;
    priority: number;
    versionId: string;
    versionNumber: number;
  }>;
  winsByProcess: DistributionRow[];
}

export const amountBandFor = (amount: number): AmountBand => {
  if (amount < 5_000) return "0–4,999";
  if (amount < 10_000) return "5,000–9,999";
  if (amount < 25_000) return "10,000–24,999";
  if (amount < 50_000) return "25,000–49,999";
  if (amount < 100_000) return "50,000–99,999";
  return "100,000+";
};

const distribution = (keys: string[], order: "count" | "numeric" | "amountBand" = "count"): DistributionRow[] => {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  const rows = [...counts].map(([key, count]) => ({ key, count }));
  if (order === "numeric") return rows.sort((a, b) => Number(a.key) - Number(b.key));
  if (order === "amountBand") return rows.sort((a, b) => AMOUNT_BANDS.indexOf(a.key as AmountBand) - AMOUNT_BANDS.indexOf(b.key as AmountBand));
  return rows.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
};

export const aggregateNoMatchAnalysis = (report: RecoveryClassificationDryRunReport): RecoveryNoMatchAnalysis => {
  const records = report.details.filter((detail) => detail.classification === "NO_MATCH");
  const matched = report.details.filter((detail) => detail.classification === "MATCHED_UNIQUE");
  const complete = records.filter((detail) =>
    detail.amount !== null && detail.customerType !== null && detail.unpaidInvoiceCount !== null);
  const amounts = complete.map((detail) => detail.amount!).sort((a, b) => a - b);
  const average = amounts.length === 0
    ? null
    : Number((amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length).toFixed(2));
  const middle = Math.floor(amounts.length / 2);
  const median = amounts.length === 0
    ? null
    : amounts.length % 2 === 1
      ? amounts[middle]
      : (amounts[middle - 1] + amounts[middle]) / 2;
  const triplets = complete.map((detail) =>
    `${detail.customerType} | unpaid=${detail.unpaidInvoiceCount} | ${amountBandFor(detail.amount!)}`);

  return {
    overall: {
      totalActiveUnpinned: report.total,
      matchedUnique: report.matchedUnique,
      noMatch: report.noMatch,
      ambiguous: report.ambiguous,
      insufficientData: report.insufficientData,
    },
    amountStatistics: {
      min: amounts[0] ?? null,
      max: amounts.at(-1) ?? null,
      average,
      median,
    },
    matchedByProcess: distribution(matched.map((detail) =>
      `${detail.selectedProcessId} (${detail.selectedProcessName})`)),
    matchedByCustomerType: distribution(matched.flatMap((detail) => detail.customerType ? [detail.customerType] : [])),
    matchedByUnpaidInvoiceCount: distribution(matched.flatMap((detail) =>
      detail.unpaidInvoiceCount === null ? [] : [String(detail.unpaidInvoiceCount)]), "numeric"),
    matchedByAmountBand: AMOUNT_BANDS.map((key) => ({
      key,
      count: matched.filter((detail) => detail.amount !== null && amountBandFor(detail.amount) === key).length,
    })),
    byCustomerType: distribution(complete.map((detail) => detail.customerType!)),
    byUnpaidInvoiceCount: distribution(complete.map((detail) => String(detail.unpaidInvoiceCount)), "numeric"),
    byAmountBand: AMOUNT_BANDS.map((key) => ({
      key,
      count: complete.filter((detail) => amountBandFor(detail.amount!) === key).length,
    })),
    byCustomerTypeAndUnpaidInvoiceCount: distribution(complete.map((detail) =>
      `${detail.customerType} | unpaid=${detail.unpaidInvoiceCount}`)),
    byCustomerTypeAndAmountBand: distribution(complete.map((detail) =>
      `${detail.customerType} | ${amountBandFor(detail.amount!)}`)),
    byUnpaidInvoiceCountAndAmountBand: distribution(complete.map((detail) =>
      `unpaid=${detail.unpaidInvoiceCount} | ${amountBandFor(detail.amount!)}`)),
    dominantPopulations: distribution(triplets).slice(0, 10),
  };
};

const toProcesses = (hypothetical: HypotheticalRecoveryProcess[]): RecoveryProcess[] =>
  hypothetical.map((process) => ({
    ...process,
    description: null,
    status: process.status ?? RecoveryProcessStatus.ACTIVE,
    createdByUserId: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    versions: process.versions.map((version) => ({
      ...version,
      recoveryProcessId: process.id,
      conditions: typeof version.conditions === "string"
        ? version.conditions
        : JSON.stringify(version.conditions),
    })),
  } as RecoveryProcess));

export const simulateNoMatchCoverage = (
  report: RecoveryClassificationDryRunReport,
  hypothetical: HypotheticalRecoveryProcess[],
): CoverageSimulation => {
  const processes = toProcesses(hypothetical);
  const source = report.details.filter((detail) => detail.classification === "NO_MATCH");
  const wins: CoverageSimulation["wins"] = [];
  let noMatch = 0;
  let ambiguous = 0;

  for (const detail of source) {
    if (detail.amount === null || detail.customerType === null || detail.unpaidInvoiceCount === null || detail.accountHasPhone === null) {
      noMatch += 1;
      continue;
    }
    const result = classifyRecoveryProcessVersion({
      amount: detail.amount,
      customerType: detail.customerType,
      unpaidInvoiceCount: detail.unpaidInvoiceCount,
      accountHasPhone: detail.accountHasPhone,
    }, processes);
    if (result.classification === "NO_MATCH") noMatch += 1;
    else if (result.classification === "AMBIGUOUS") ambiguous += 1;
    else wins.push({
      creanceId: detail.creanceId,
      processId: result.match.process.id,
      processName: result.match.process.name,
      priority: result.match.process.priority,
      versionId: result.match.version.id,
      versionNumber: result.match.version.versionNumber,
    });
  }

  return {
    inputNoMatch: source.length,
    matchedUnique: wins.length,
    noMatch,
    ambiguous,
    wins,
    winsByProcess: distribution(wins.map((win) => `${win.processId} (${win.processName})`)),
  };
};
