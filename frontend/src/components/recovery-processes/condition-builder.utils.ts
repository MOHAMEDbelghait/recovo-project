import type {
  ClientType,
  RecoveryConditionField,
  RecoveryConditionGroup,
  RecoveryConditionLeaf,
  RecoveryConditionNode,
  RecoveryConditionOperator,
  RecoveryLogicalOperator,
} from "@/types/recovery-process";
import { CLIENT_TYPES } from "@/types/recovery-process";

export const DEFAULT_GROUP_OPERATOR: RecoveryLogicalOperator = "AND";
export const DEFAULT_FIELD: RecoveryConditionField = "AMOUNT";
export const DEFAULT_OPERATOR: RecoveryConditionOperator = ">=";

export const createConditionLeaf = (): RecoveryConditionLeaf => ({
  type: "condition",
  field: DEFAULT_FIELD,
  operator: DEFAULT_OPERATOR,
  value: 0,
});

export const createConditionGroup = (): RecoveryConditionGroup => ({
  type: "group",
  operator: DEFAULT_GROUP_OPERATOR,
  children: [createConditionLeaf()],
});

export const isGroup = (node: RecoveryConditionNode): node is RecoveryConditionGroup =>
  node.type === "group";

export const isLeaf = (node: RecoveryConditionNode): node is RecoveryConditionLeaf =>
  node.type === "condition";

type Path = number[];

/**
 * Returns a deep clone of the tree so React state updates stay immutable.
 */
export const cloneTree = (node: RecoveryConditionNode): RecoveryConditionNode =>
  JSON.parse(JSON.stringify(node)) as RecoveryConditionNode;

/**
 * Updates the node at the given path by passing it to `updater`. The path is a
 * list of child indexes descending from the root group.
 */
export const updateNodeAtPath = (
  root: RecoveryConditionGroup,
  path: Path,
  updater: (node: RecoveryConditionNode) => RecoveryConditionNode,
): RecoveryConditionGroup => {
  const next = cloneTree(root) as RecoveryConditionGroup;

  const walk = (current: RecoveryConditionGroup, remaining: Path): RecoveryConditionGroup => {
    if (remaining.length === 0) {
      return updater(current) as RecoveryConditionGroup;
    }

    const [head, ...tail] = remaining;
    const children = current.children.map((child, index) => {
      if (index !== head) return child;
      if (tail.length === 0) {
        return updater(child);
      }
      if (!isGroup(child)) {
        throw new Error("Cannot descend into a condition leaf");
      }
      return walk(child, tail);
    });

    return { ...current, children };
  };

  return walk(next, path);
};

/**
 * Removes the child at `path`. If the root itself is targeted, returns a new
 * empty-ish group with one default leaf so the tree never becomes structurally
 * invalid.
 */
export const removeNodeAtPath = (
  root: RecoveryConditionGroup,
  path: Path,
): RecoveryConditionGroup => {
  if (path.length === 0) {
    return createConditionGroup();
  }

  const next = cloneTree(root) as RecoveryConditionGroup;

  const walk = (current: RecoveryConditionGroup, remaining: Path): RecoveryConditionGroup => {
    if (remaining.length === 1) {
      const [index] = remaining;
      const children = current.children.filter((_, i) => i !== index);
      // Avoid empty groups: if this removal empties the current group, insert a
      // placeholder leaf. The validator will surface this as an error.
      return { ...current, children: children.length > 0 ? children : [createConditionLeaf()] };
    }

    const [head, ...tail] = remaining;
    const children = current.children.map((child, index) => {
      if (index !== head) return child;
      if (!isGroup(child)) {
        throw new Error("Cannot descend into a condition leaf");
      }
      return walk(child, tail);
    });

    return { ...current, children };
  };

  return walk(next, path);
};

/**
 * Adds a new child leaf at `path` (which points to a group).
 */
export const addConditionAtPath = (
  root: RecoveryConditionGroup,
  path: Path,
): RecoveryConditionGroup =>
  updateNodeAtPath(root, path, (node) => {
    if (!isGroup(node)) return node;
    return { ...node, children: [...node.children, createConditionLeaf()] };
  });

/**
 * Adds a new nested group at `path` (which points to a group).
 */
export const addGroupAtPath = (
  root: RecoveryConditionGroup,
  path: Path,
): RecoveryConditionGroup =>
  updateNodeAtPath(root, path, (node) => {
    if (!isGroup(node)) return node;
    return { ...node, children: [...node.children, createConditionGroup()] };
  });

export interface ValidationError {
  path: Path;
  message: string;
}

/**
 * Validates a condition tree against the backend schema rules.
 * Returns an array of errors, empty when valid.
 */
export const validateConditionTree = (
  node: RecoveryConditionNode,
  path: Path = [],
): ValidationError[] => {
  const errors: ValidationError[] = [];

  if (isGroup(node)) {
    if (node.children.length === 0) {
      errors.push({ path, message: "emptyGroup" });
    }

    for (const [index, child] of node.children.entries()) {
      errors.push(...validateConditionTree(child, [...path, index]));
    }
  } else {
    if (!node.field) {
      errors.push({ path, message: "missingField" });
    }
    if (!node.operator) {
      errors.push({ path, message: "missingOperator" });
    }
    if (node.field === "CUSTOMER_TYPE") {
      if (!CLIENT_TYPES.includes(node.value as ClientType)) {
        errors.push({ path, message: "invalidValue" });
      }
    } else if (typeof node.value !== "number" || Number.isNaN(node.value)) {
      errors.push({ path, message: "invalidValue" });
    }
  }

  return errors;
};

export const isConditionTreeValid = (node: RecoveryConditionNode): boolean =>
  validateConditionTree(node).length === 0;
