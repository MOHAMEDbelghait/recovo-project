import type { Translator } from "@/lib/i18n/t";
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
  value: Number.NaN,
});

export const createConditionGroup = (): RecoveryConditionGroup => ({
  type: "group",
  operator: DEFAULT_GROUP_OPERATOR,
  children: [],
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
  structuredClone(node);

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
 * Removes the child at `path`. Empty groups remain visible and are rejected by
 * validation until the admin adds a condition or removes the nested group.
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
      return { ...current, children };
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
    } else if (node.field === "ACCOUNT_HAS_PHONE") {
      if (typeof node.value !== "boolean") {
        errors.push({ path, message: "invalidValue" });
      }
    } else if (typeof node.value !== "number" || Number.isNaN(node.value)) {
      errors.push({ path, message: "invalidValue" });
    }
  }

  return errors;
};

const formatLeafSummary = (node: RecoveryConditionLeaf, t: Translator): string => {
  const fieldName =
    node.field === "AMOUNT"
      ? t("recoveryProcess.fieldAmount")
      : node.field === "UNPAID_INVOICE_COUNT"
        ? t("recoveryProcess.fieldUnpaidInvoiceCount")
        : node.field === "CUSTOMER_TYPE"
          ? t("recoveryProcess.fieldCustomerType")
          : t("recoveryProcess.fieldAccountHasPhone");

  let valueLabel: string;
  if (node.field === "CUSTOMER_TYPE") {
    valueLabel =
      node.value === "INDIVIDUAL"
        ? t("recoveryProcess.customerType.individual")
        : t("recoveryProcess.customerType.organization");
  } else if (node.field === "ACCOUNT_HAS_PHONE") {
    valueLabel = node.value ? t("common.yes") : t("common.no");
  } else if (typeof node.value === "number" && !Number.isNaN(node.value)) {
    valueLabel = node.value.toLocaleString("en-US");
  } else {
    valueLabel = String(node.value);
  }

  return `${fieldName} ${node.operator} ${valueLabel}`;
};

const formatGroupSummary = (
  node: RecoveryConditionGroup,
  t: Translator,
  parentOperator?: RecoveryLogicalOperator,
): string | null => {
  if (node.children.length === 0) {
    return null;
  }

  const parts: string[] = [];
  for (const child of node.children) {
    if (isGroup(child)) {
      const inner = formatGroupSummary(child, t, node.operator);
      if (inner !== null) {
        parts.push(inner);
      }
    } else {
      parts.push(formatLeafSummary(child, t));
    }
  }

  if (parts.length === 0) {
    return null;
  }

  const separator = ` ${node.operator === "AND" ? t("recoveryProcess.and") : t("recoveryProcess.or")} `;
  const joined = parts.join(separator);

  if (parentOperator && parentOperator !== node.operator) {
    return `(${joined})`;
  }

  return joined;
};

export const formatConditionSummary = (node: RecoveryConditionNode, t: Translator): string | null => {
  if (isGroup(node)) {
    return formatGroupSummary(node, t);
  }
  return formatLeafSummary(node, t);
};

export const isConditionTreeValid = (node: RecoveryConditionNode): boolean =>
  validateConditionTree(node).length === 0;
