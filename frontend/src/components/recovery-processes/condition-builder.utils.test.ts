import { describe, it, expect } from "vitest";
import {
  addConditionAtPath,
  addGroupAtPath,
  createConditionGroup,
  createConditionLeaf,
  isConditionTreeValid,
  removeNodeAtPath,
  updateNodeAtPath,
  validateConditionTree,
} from "./condition-builder.utils";
import type { RecoveryConditionGroup } from "@/types/recovery-process";

const simpleAndGroup = (): RecoveryConditionGroup => ({
  type: "group",
  operator: "AND",
  children: [
    { type: "condition", field: "AMOUNT", operator: ">=", value: 1000 },
    { type: "condition", field: "UNPAID_INVOICE_COUNT", operator: ">", value: 0 },
  ],
});

const nestedGroup = (): RecoveryConditionGroup => ({
  type: "group",
  operator: "OR",
  children: [
    { type: "condition", field: "AMOUNT", operator: ">=", value: 200_000 },
    {
      type: "group",
      operator: "AND",
      children: [
        { type: "condition", field: "AMOUNT", operator: ">=", value: 30_000 },
        { type: "condition", field: "AMOUNT", operator: "<", value: 200_000 },
      ],
    },
  ],
});

describe("condition builder utilities", () => {
  describe("createConditionLeaf", () => {
    it("returns a leaf with safe defaults", () => {
      const leaf = createConditionLeaf();
      expect(leaf).toEqual({ type: "condition", field: "AMOUNT", operator: ">=", value: 0 });
    });
  });

  describe("createConditionGroup", () => {
    it("returns a non-empty AND group with one leaf", () => {
      const group = createConditionGroup();
      expect(group.type).toBe("group");
      expect(group.operator).toBe("AND");
      expect(group.children).toHaveLength(1);
      expect(group.children[0]).toHaveProperty("type", "condition");
    });
  });

  describe("updateNodeAtPath", () => {
    it("updates a leaf at the root level", () => {
      const root = simpleAndGroup();
      const next = updateNodeAtPath(root, [1], (node) => ({
        ...(node as { type: "condition"; field: "AMOUNT"; operator: ">="; value: number }),
        value: 5,
      }));
      expect(next.children[1]).toEqual({ type: "condition", field: "UNPAID_INVOICE_COUNT", operator: ">", value: 5 });
    });

    it("updates a nested group operator", () => {
      const root = nestedGroup();
      const next = updateNodeAtPath(root, [1], (node) => ({
        ...(node as RecoveryConditionGroup),
        operator: "OR",
      }));
      expect((next.children[1] as RecoveryConditionGroup).operator).toBe("OR");
    });
  });

  describe("addConditionAtPath", () => {
    it("appends a condition to a group", () => {
      const root = simpleAndGroup();
      const next = addConditionAtPath(root, []);
      expect(next.children).toHaveLength(3);
      expect(next.children[2]).toEqual(createConditionLeaf());
    });
  });

  describe("addGroupAtPath", () => {
    it("appends a nested group with one default leaf", () => {
      const root = simpleAndGroup();
      const next = addGroupAtPath(root, []);
      expect(next.children).toHaveLength(3);
      const added = next.children[2];
      expect(added.type).toBe("group");
      expect((added as RecoveryConditionGroup).children).toHaveLength(1);
    });
  });

  describe("removeNodeAtPath", () => {
    it("removes a root-level condition", () => {
      const root = simpleAndGroup();
      const next = removeNodeAtPath(root, [0]);
      expect(next.children).toHaveLength(1);
      expect(next.children[0]).toEqual(root.children[1]);
    });

    it("removes a nested group", () => {
      const root = nestedGroup();
      const next = removeNodeAtPath(root, [1]);
      expect(next.children).toHaveLength(1);
      expect(next.children[0]).toEqual(root.children[0]);
    });

    it("never leaves an empty group when removing the last child", () => {
      const root: RecoveryConditionGroup = {
        type: "group",
        operator: "AND",
        children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 1 }],
      };
      const next = removeNodeAtPath(root, [0]);
      expect(next.children.length).toBeGreaterThan(0);
    });
  });

  describe("validateConditionTree", () => {
    it("accepts a valid simple AND group", () => {
      expect(validateConditionTree(simpleAndGroup())).toEqual([]);
      expect(isConditionTreeValid(simpleAndGroup())).toBe(true);
    });

    it("accepts a valid nested OR group", () => {
      expect(validateConditionTree(nestedGroup())).toEqual([]);
      expect(isConditionTreeValid(nestedGroup())).toBe(true);
    });

    it("rejects a missing field", () => {
      const tree: RecoveryConditionGroup = {
        type: "group",
        operator: "AND",
        children: [
          // @ts-expect-error deliberately invalid value for validation test
          { type: "condition", field: undefined, operator: ">=", value: 100 },
        ],
      };
      const errors = validateConditionTree(tree);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toBe("missingField");
    });

    it("rejects a missing operator", () => {
      const tree: RecoveryConditionGroup = {
        type: "group",
        operator: "AND",
        children: [
          // @ts-expect-error deliberately invalid value for validation test
          { type: "condition", field: "AMOUNT", operator: undefined, value: 100 },
        ],
      };
      const errors = validateConditionTree(tree);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toBe("missingOperator");
    });

    it("rejects a non-numeric value", () => {
      const tree: RecoveryConditionGroup = {
        type: "group",
        operator: "AND",
        children: [
          { type: "condition", field: "AMOUNT", operator: ">=", value: NaN },
        ],
      };
      const errors = validateConditionTree(tree);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toBe("invalidValue");
    });

    it("rejects an empty group", () => {
      const tree: RecoveryConditionGroup = { type: "group", operator: "AND", children: [] };
      const errors = validateConditionTree(tree);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toBe("emptyGroup");
      expect(isConditionTreeValid(tree)).toBe(false);
    });

    it("rejects errors inside nested groups", () => {
      const tree: RecoveryConditionGroup = {
        type: "group",
        operator: "AND",
        children: [
          { type: "condition", field: "AMOUNT", operator: ">=", value: 100 },
          { type: "group", operator: "OR", children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: NaN }] },
        ],
      };
      const errors = validateConditionTree(tree);
      expect(errors).toHaveLength(1);
      expect(errors[0].path).toEqual([1, 0]);
      expect(errors[0].message).toBe("invalidValue");
    });
  });

  describe("loading and saving existing trees", () => {
    it("preserves an existing condition tree without mutation", () => {
      const original = nestedGroup();
      const next = updateNodeAtPath(original, [0], (node) => ({
        ...(node as { type: "condition"; field: "AMOUNT"; operator: ">="; value: number }),
        value: 250_000,
      }));
      expect(original.children[0]).toEqual({ type: "condition", field: "AMOUNT", operator: ">=", value: 200_000 });
      expect(next.children[0]).toEqual({ type: "condition", field: "AMOUNT", operator: ">=", value: 250_000 });
    });

    it("produces a tree matching the backend schema after edits", () => {
      const tree = createConditionGroup();
      const withCondition = addConditionAtPath(tree, []);
      const valid = isConditionTreeValid(withCondition);
      expect(valid).toBe(true);
      expect(withCondition.type).toBe("group");
      expect(withCondition.children.every((child) => child.type === "condition")).toBe(true);
    });
  });
});
