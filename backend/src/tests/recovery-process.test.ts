import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  RecoveryConditionField,
  RecoveryConditionOperator,
  RecoveryLogicalOperator,
} from "../constants/recoveryProcess.js";
import {
  RecoveryConditionLeafSchema,
  RecoveryConditionGroupSchema,
  RecoveryProcessInputSchema,
} from "../modules/recovery-processes/recovery-processes.types.js";
import { evaluateConditions } from "../modules/recovery-processes/recovery-processes.evaluator.js";
import {
  DEFAULT_RECOVERY_VERSION_CONDITIONS,
  DEFAULT_RECOVERY_VERSION_ORDER,
} from "../constants/defaultRecoveryProcess.js";

describe("RecoveryCondition validation", () => {
  test("accepts a simple leaf condition", () => {
    const leaf = {
      type: "condition" as const,
      field: RecoveryConditionField.AMOUNT,
      operator: RecoveryConditionOperator.GTE,
      value: 30000,
    };
    expect(() => RecoveryConditionLeafSchema.parse(leaf)).not.toThrow();
  });

  test("rejects an unsupported field", () => {
    const leaf = {
      type: "condition" as const,
      field: "PHONE",
      operator: RecoveryConditionOperator.GTE,
      value: 30000,
    };
    expect(() => RecoveryConditionLeafSchema.parse(leaf)).toThrow();
  });

  test.each([
    RecoveryConditionOperator.EQ,
    RecoveryConditionOperator.NEQ,
    RecoveryConditionOperator.GT,
    RecoveryConditionOperator.GTE,
    RecoveryConditionOperator.LT,
    RecoveryConditionOperator.LTE,
  ])("accepts operator %s", (operator) => {
    const leaf = {
      type: "condition" as const,
      field: RecoveryConditionField.AMOUNT,
      operator,
      value: 1,
    };
    expect(() => RecoveryConditionLeafSchema.parse(leaf)).not.toThrow();
  });

  test("rejects an unsupported operator", () => {
    const leaf = {
      type: "condition" as const,
      field: RecoveryConditionField.AMOUNT,
      operator: "~",
      value: 30000,
    };
    expect(() => RecoveryConditionLeafSchema.parse(leaf)).toThrow();
  });

  test("rejects a condition missing required fields", () => {
    const leaf = {
      type: "condition" as const,
      field: RecoveryConditionField.AMOUNT,
      value: 30000,
    };
    expect(() => RecoveryConditionLeafSchema.parse(leaf)).toThrow();
  });
});

describe("RecoveryConditionGroup validation", () => {
  test("accepts a flat AND group with two leaf conditions", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 30000 },
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.LT, value: 200000 },
      ],
    };
    expect(() => RecoveryConditionGroupSchema.parse(group)).not.toThrow();
  });

  test("accepts a flat OR group with two leaf conditions", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.OR,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 100000 },
        { type: "condition" as const, field: RecoveryConditionField.UNPAID_INVOICE_COUNT, operator: RecoveryConditionOperator.GTE, value: 2 },
      ],
    };
    expect(() => RecoveryConditionGroupSchema.parse(group)).not.toThrow();
  });

  test("rejects a group with no children", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [],
    };
    expect(() => RecoveryConditionGroupSchema.parse(group)).toThrow();
  });

  test("accepts nested groups to arbitrary depth", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 30000 },
        { type: "condition" as const, field: RecoveryConditionField.UNPAID_INVOICE_COUNT, operator: RecoveryConditionOperator.GTE, value: 2 },
        {
          type: "group" as const,
          operator: RecoveryLogicalOperator.OR,
          children: [
            { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 100000 },
            {
              type: "group" as const,
              operator: RecoveryLogicalOperator.AND,
              children: [
                { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 50000 },
                { type: "condition" as const, field: RecoveryConditionField.UNPAID_INVOICE_COUNT, operator: RecoveryConditionOperator.GTE, value: 5 },
              ],
            },
          ],
        },
      ],
    };
    expect(() => RecoveryConditionGroupSchema.parse(group)).not.toThrow();
  });

  test("rejects a group with an invalid child type", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [{ type: "foo" as const }],
    };
    expect(() => RecoveryConditionGroupSchema.parse(group)).toThrow();
  });

  test("rejects an unsupported logical operator", () => {
    const group = {
      type: "group" as const,
      operator: "XOR",
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 },
      ],
    };
    expect(() => RecoveryConditionGroupSchema.parse(group)).toThrow();
  });
});

describe("RecoveryProcessInputSchema validation", () => {
  const baseInput = {
    name: "Test Process",
    description: "A test process",
    priority: 0,
    conditions: {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 1 },
      ],
    },
    steps: [
      { stepIndex: 0, durationValue: 1, durationUnit: "DAY" as const },
    ],
  };

  test("accepts a valid process with initial conditions and steps", () => {
    expect(() => RecoveryProcessInputSchema.parse(baseInput)).not.toThrow();
  });

  test("rejects a process without steps", () => {
    expect(() => RecoveryProcessInputSchema.parse({ ...baseInput, steps: [] })).toThrow();
  });

  test("rejects an invalid duration unit", () => {
    expect(() => RecoveryProcessInputSchema.parse({
      ...baseInput,
      steps: [{ stepIndex: 0, durationValue: 1, durationUnit: "HOUR" }],
    })).toThrow();
  });
});

describe("Recovery condition evaluation", () => {
  test("evaluates simple amount comparisons", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 200000 },
      ],
    };
    expect(evaluateConditions({ amount: 250000, unpaidInvoiceCount: 1 }, group)).toBe(true);
    expect(evaluateConditions({ amount: 100000, unpaidInvoiceCount: 1 }, group)).toBe(false);
  });

  test("evaluates AND groups", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 30000 },
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.LT, value: 200000 },
      ],
    };
    expect(evaluateConditions({ amount: 50000, unpaidInvoiceCount: 1 }, group)).toBe(true);
    expect(evaluateConditions({ amount: 250000, unpaidInvoiceCount: 1 }, group)).toBe(false);
    expect(evaluateConditions({ amount: 10000, unpaidInvoiceCount: 1 }, group)).toBe(false);
  });

  test("evaluates OR groups", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.OR,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 100000 },
        { type: "condition" as const, field: RecoveryConditionField.UNPAID_INVOICE_COUNT, operator: RecoveryConditionOperator.GTE, value: 5 },
      ],
    };
    expect(evaluateConditions({ amount: 50000, unpaidInvoiceCount: 5 }, group)).toBe(true);
    expect(evaluateConditions({ amount: 150000, unpaidInvoiceCount: 1 }, group)).toBe(true);
    expect(evaluateConditions({ amount: 50000, unpaidInvoiceCount: 1 }, group)).toBe(false);
  });

  test("evaluates nested AND/OR groups", () => {
    const group = {
      type: "group" as const,
      operator: RecoveryLogicalOperator.AND,
      children: [
        { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 30000 },
        { type: "condition" as const, field: RecoveryConditionField.UNPAID_INVOICE_COUNT, operator: RecoveryConditionOperator.GTE, value: 2 },
        {
          type: "group" as const,
          operator: RecoveryLogicalOperator.OR,
          children: [
            { type: "condition" as const, field: RecoveryConditionField.AMOUNT, operator: RecoveryConditionOperator.GTE, value: 100000 },
            { type: "condition" as const, field: RecoveryConditionField.UNPAID_INVOICE_COUNT, operator: RecoveryConditionOperator.GTE, value: 5 },
          ],
        },
      ],
    };
    expect(evaluateConditions({ amount: 50000, unpaidInvoiceCount: 3 }, group)).toBe(false);
    expect(evaluateConditions({ amount: 120000, unpaidInvoiceCount: 2 }, group)).toBe(true);
    expect(evaluateConditions({ amount: 40000, unpaidInvoiceCount: 5 }, group)).toBe(true);
  });

  test.each([
    ["malformed leaf", { type: "condition", field: "AMOUNT" }],
    ["malformed group", { type: "group", operator: "AND", children: [] }],
    ["unsupported field", { type: "condition", field: "UNKNOWN", operator: "=", value: 1 }],
    ["unsupported operator", { type: "condition", field: "AMOUNT", operator: "CONTAINS", value: 1 }],
    ["invalid numeric value", { type: "condition", field: "AMOUNT", operator: ">=", value: Number.NaN }],
    ["invalid customer type", { type: "condition", field: "CUSTOMER_TYPE", operator: "=", value: "UNKNOWN" }],
  ])("fails closed for %s", (_name, conditions) => {
    expect(evaluateConditions(
      { amount: 100, unpaidInvoiceCount: 1, customerType: "INDIVIDUAL" },
      conditions,
    )).toBe(false);
  });

  test("fails closed when an unexpected evaluator error occurs", () => {
    const throwingNode = new Proxy({}, { get: () => { throw new Error("unexpected"); } });
    expect(evaluateConditions(
      { amount: 100, unpaidInvoiceCount: 1, customerType: "INDIVIDUAL" },
      throwingNode,
    )).toBe(false);
  });

  test("evaluates migrated default version conditions", () => {
    for (const versionId of DEFAULT_RECOVERY_VERSION_ORDER) {
      const conditions = JSON.parse(DEFAULT_RECOVERY_VERSION_CONDITIONS[versionId]) as {
        type: "group";
        operator: RecoveryLogicalOperator;
        children: unknown[];
      };
      expect(conditions.type).toBe("group");
      expect(conditions.operator).toBe(RecoveryLogicalOperator.AND);
      expect(conditions.children.length).toBeGreaterThan(0);
    }
  });
});
