import { Decimal } from "decimal.js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { runRecoveryClassificationDryRun } from "../modules/recovery-processes/recovery-classification-dry-run.service.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: { getRepository: vi.fn() },
}));

const condition = (field: string, operator: string, value: number | string) => JSON.stringify({
  type: "group",
  operator: "AND",
  children: [{ type: "condition", field, operator, value }],
});

const creance = (
  id: string,
  amount: number | null,
  unpaidInvoiceCount: number,
  customerType: "INDIVIDUAL" | "ORGANIZATION" | null,
) => ({
  id,
  status: "PENDING",
  amount: amount === null ? null : new Decimal(amount),
  unpaidInvoiceCount,
  recoveryProcessVersionId: null,
  relanceStepIndex: 3,
  relanceStepUpdatedAt: new Date("2026-01-01T00:00:00Z"),
  account: {
    id: `account-${id}`,
    custcode: `CUST-${id}`,
    client: customerType ? { id: `client-${id}`, type: customerType } : null,
  },
});

describe("recovery classification dry run", () => {
  beforeEach(() => vi.clearAllMocks());

  test("classifies every row exactly once using production priority/version semantics without writes", async () => {
    const rows = [
      creance("unique", 200, 1, "INDIVIDUAL"),
      creance("ambiguous", 200, 5, "ORGANIZATION"),
      creance("no-match", 50, 1, "INDIVIDUAL"),
      creance("insufficient", null, 1, null),
    ];
    const originalState = rows.map((row) => ({
      id: row.id,
      recoveryProcessVersionId: row.recoveryProcessVersionId,
      relanceStepIndex: row.relanceStepIndex,
      relanceStepUpdatedAt: row.relanceStepUpdatedAt,
    }));
    const creanceRepo = {
      find: vi.fn().mockResolvedValue(rows),
      save: vi.fn(), update: vi.fn(), insert: vi.fn(), delete: vi.fn(), remove: vi.fn(), softRemove: vi.fn(),
    };
    const processRepo = {
      find: vi.fn().mockResolvedValue([
        {
          id: "process-zero",
          name: "Priority zero",
          status: "ACTIVE",
          priority: 0,
          versions: [
            { id: "version-two", versionNumber: 2, conditions: condition("AMOUNT", ">=", 100) },
            { id: "version-one", versionNumber: 1, conditions: condition("AMOUNT", ">=", 100) },
          ],
        },
        {
          id: "process-ambiguous",
          name: "Same priority",
          status: "ACTIVE",
          priority: 0,
          versions: [{ id: "version-ambiguous", versionNumber: 1, conditions: condition("UNPAID_INVOICE_COUNT", ">=", 5) }],
        },
        {
          id: "process-ten",
          name: "Lower precedence",
          status: "ACTIVE",
          priority: 10,
          versions: [{ id: "version-ten", versionNumber: 1, conditions: condition("AMOUNT", ">=", 100) }],
        },
        {
          id: "malformed",
          name: "Malformed",
          status: "ACTIVE",
          priority: 0,
          versions: [{ id: "malformed-version", versionNumber: 1, conditions: "not-json" }],
        },
        {
          id: "inactive",
          name: "Inactive",
          status: "INACTIVE",
          priority: 0,
          versions: [{ id: "inactive-version", versionNumber: 1, conditions: condition("AMOUNT", ">=", 1) }],
        },
      ]),
      save: vi.fn(), update: vi.fn(), insert: vi.fn(), delete: vi.fn(), remove: vi.fn(), softRemove: vi.fn(),
    };
    vi.mocked(AppDataSource.getRepository)
      .mockReturnValueOnce(creanceRepo as never)
      .mockReturnValueOnce(processRepo as never);

    const report = await runRecoveryClassificationDryRun();

    expect(report).toMatchObject({ total: 4, matchedUnique: 1, ambiguous: 1, noMatch: 1, insufficientData: 1 });
    expect(report.matchedUnique + report.ambiguous + report.noMatch + report.insufficientData).toBe(report.total);
    expect(report.details.find((detail) => detail.creanceId === "unique")).toMatchObject({
      classification: "MATCHED_UNIQUE",
      selectedProcessId: "process-zero",
      selectedPriority: 0,
      selectedVersionId: "version-one",
      selectedVersionNumber: 1,
    });
    expect(report.details.find((detail) => detail.creanceId === "ambiguous")).toMatchObject({ classification: "AMBIGUOUS" });
    expect(report.details.find((detail) => detail.creanceId === "no-match")).toMatchObject({ classification: "NO_MATCH" });
    expect(report.details.find((detail) => detail.creanceId === "insufficient")).toMatchObject({
      classification: "INSUFFICIENT_DATA",
      amount: null,
      customerType: null,
    });
    expect(rows.map((row) => ({
      id: row.id,
      recoveryProcessVersionId: row.recoveryProcessVersionId,
      relanceStepIndex: row.relanceStepIndex,
      relanceStepUpdatedAt: row.relanceStepUpdatedAt,
    }))).toEqual(originalState);
    for (const repo of [creanceRepo, processRepo]) {
      expect(repo.save).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
      expect(repo.insert).not.toHaveBeenCalled();
      expect(repo.delete).not.toHaveBeenCalled();
      expect(repo.remove).not.toHaveBeenCalled();
      expect(repo.softRemove).not.toHaveBeenCalled();
    }
  });
});
