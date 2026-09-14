import { describe, expect, test } from "vitest";
import {
  AMOUNT_BANDS,
  aggregateNoMatchAnalysis,
  amountBandFor,
  simulateNoMatchCoverage,
  type HypotheticalRecoveryProcess,
} from "../modules/recovery-processes/recovery-classification-analysis.js";
import type {
  RecoveryClassificationDryRunDetail,
  RecoveryClassificationDryRunReport,
} from "../modules/recovery-processes/recovery-classification-dry-run.service.js";

const detail = (
  creanceId: string,
  amount: number,
  customerType: "INDIVIDUAL" | "ORGANIZATION",
  unpaidInvoiceCount: number,
): RecoveryClassificationDryRunDetail => ({
  creanceId,
  custcode: `CUST-${creanceId}`,
  status: "PENDING",
  amount,
  customerType,
  accountHasPhone: false,
  unpaidInvoiceCount,
  classification: "NO_MATCH",
  selectedProcessId: null,
  selectedProcessName: null,
  selectedPriority: null,
  selectedVersionId: null,
  selectedVersionNumber: null,
  reason: "No active recovery process matches current facts",
});

const report = (details: RecoveryClassificationDryRunDetail[]): RecoveryClassificationDryRunReport => ({
  generatedAt: "2026-01-01T00:00:00.000Z",
  total: details.length,
  matchedUnique: 0,
  noMatch: details.length,
  ambiguous: 0,
  insufficientData: 0,
  details,
});

const conditions = (minimum: number) => ({
  type: "group",
  operator: "AND",
  children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: minimum }],
});

const process = (id: string, priority: number, minimum: number): HypotheticalRecoveryProcess => ({
  id,
  name: id,
  priority,
  versions: [{ id: `${id}-v1`, versionNumber: 1, conditions: conditions(minimum) }],
});

describe("NO_MATCH classification analysis", () => {
  test("uses deterministic amount band boundaries", () => {
    expect([
      amountBandFor(0), amountBandFor(4_999), amountBandFor(5_000), amountBandFor(9_999),
      amountBandFor(10_000), amountBandFor(24_999), amountBandFor(25_000), amountBandFor(49_999),
      amountBandFor(50_000), amountBandFor(99_999), amountBandFor(100_000),
    ]).toEqual([
      "0–4,999", "0–4,999", "5,000–9,999", "5,000–9,999",
      "10,000–24,999", "10,000–24,999", "25,000–49,999", "25,000–49,999",
      "50,000–99,999", "50,000–99,999", "100,000+",
    ]);
  });

  test("aggregates deterministic distributions and amount statistics", () => {
    const analysis = aggregateNoMatchAnalysis(report([
      detail("a", 1_000, "INDIVIDUAL", 1),
      detail("b", 6_000, "INDIVIDUAL", 2),
      detail("c", 12_000, "ORGANIZATION", 2),
      detail("d", 120_000, "ORGANIZATION", 5),
    ]));

    expect(analysis.byAmountBand.map(({ key }) => key)).toEqual([...AMOUNT_BANDS]);
    expect(analysis.byAmountBand.map(({ count }) => count).reduce((sum, count) => sum + count, 0)).toBe(4);
    expect(analysis.byCustomerType).toEqual([
      { key: "INDIVIDUAL", count: 2 },
      { key: "ORGANIZATION", count: 2 },
    ]);
    expect(analysis.byUnpaidInvoiceCount).toEqual([
      { key: "1", count: 1 },
      { key: "2", count: 2 },
      { key: "5", count: 1 },
    ]);
    expect(analysis.amountStatistics).toEqual({ min: 1_000, max: 120_000, average: 34_750, median: 9_000 });
  });

  test("simulation is immutable, priority-aware, ambiguity-aware, and fails closed for malformed conditions", () => {
    const source = report([
      detail("priority", 200, "INDIVIDUAL", 1),
      detail("ambiguous", 500, "ORGANIZATION", 2),
      detail("unmatched", 50, "INDIVIDUAL", 1),
    ]);
    const hypothetical: HypotheticalRecoveryProcess[] = [
      process("priority-10", 10, 100),
      process("priority-0", 0, 100),
      process("ambiguous-0", 0, 400),
      {
        id: "malformed",
        name: "Malformed",
        priority: 0,
        versions: [{ id: "malformed-v1", versionNumber: 1, conditions: "not-json" }],
      },
    ];
    const original = structuredClone({ source, hypothetical });

    const simulation = simulateNoMatchCoverage(source, hypothetical);

    expect(simulation).toMatchObject({ inputNoMatch: 3, matchedUnique: 1, ambiguous: 1, noMatch: 1 });
    expect(simulation.wins[0]).toMatchObject({ creanceId: "priority", processId: "priority-0", priority: 0 });
    expect(simulation.matchedUnique + simulation.ambiguous + simulation.noMatch).toBe(simulation.inputNoMatch);
    expect({ source, hypothetical }).toEqual(original);
  });
});
