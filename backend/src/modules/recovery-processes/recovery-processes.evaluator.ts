import {
  RECOVERY_CONDITION_FIELDS,
  RECOVERY_CONDITION_OPERATORS,
  RECOVERY_LOGICAL_OPERATORS,
  RecoveryConditionField,
  RecoveryConditionOperator,
  RecoveryLogicalOperator,
} from "../../constants/recoveryProcess.js";
import { CLIENT_TYPE, type ClientType } from "../../entities/Client.js";
import type { RecoveryConditionLeaf, RecoveryConditionNode } from "./recovery-processes.types.js";

export interface CreanceFacts {
  amount: number;
  unpaidInvoiceCount: number;
  customerType: ClientType;
  accountHasPhone: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const getFieldValue = (facts: CreanceFacts, field: RecoveryConditionField): number | ClientType | boolean | undefined => {
  switch (field) {
    case RecoveryConditionField.AMOUNT:
      return facts.amount;
    case RecoveryConditionField.UNPAID_INVOICE_COUNT:
      return facts.unpaidInvoiceCount;
    case RecoveryConditionField.CUSTOMER_TYPE:
      return facts.customerType;
    case RecoveryConditionField.ACCOUNT_HAS_PHONE:
      return facts.accountHasPhone;
    default:
      return undefined;
  }
};

const isValidLeaf = (value: Record<string, unknown>): boolean => {
  if (value.type !== "condition") return false;
  if (!RECOVERY_CONDITION_FIELDS.includes(value.field as RecoveryConditionField)) return false;
  if (!RECOVERY_CONDITION_OPERATORS.includes(value.operator as RecoveryConditionOperator)) return false;

  if (value.field === RecoveryConditionField.CUSTOMER_TYPE) {
    return CLIENT_TYPE.includes(value.value as ClientType);
  }
  if (value.field === RecoveryConditionField.ACCOUNT_HAS_PHONE) {
    return typeof value.value === "boolean";
  }
  return typeof value.value === "number" && Number.isFinite(value.value);
};

/**
 * Numeric comparisons are only valid for numeric fields. Customer type is a
 * string, so > / >= / < / <= always evaluate to false for that field. This
 * prevents accidental string comparison while still allowing equality checks.
 */
const compare = (
  left: number | ClientType | boolean,
  right: number | ClientType | boolean,
  operator: RecoveryConditionOperator,
): boolean => {
  if (typeof left !== "number" || typeof right !== "number") {
    if (typeof left !== typeof right) return false;
    if (operator === RecoveryConditionOperator.EQ) return left === right;
    if (operator === RecoveryConditionOperator.NEQ) return left !== right;
    return false;
  }

  switch (operator) {
    case RecoveryConditionOperator.EQ:
      return left === right;
    case RecoveryConditionOperator.NEQ:
      return left !== right;
    case RecoveryConditionOperator.GT:
      return left > right;
    case RecoveryConditionOperator.GTE:
      return left >= right;
    case RecoveryConditionOperator.LT:
      return left < right;
    case RecoveryConditionOperator.LTE:
      return left <= right;
    default:
      return false;
  }
};

const evaluateNode = (facts: CreanceFacts, node: unknown): boolean => {
  if (!isRecord(node)) return false;
  if (node.type === "condition") {
    if (!isValidLeaf(node)) return false;
    const leaf = node as unknown as RecoveryConditionLeaf;
    const left = getFieldValue(facts, leaf.field);
    return left !== undefined && compare(left, leaf.value, leaf.operator);
  }
  if (node.type !== "group") return false;
  if (!RECOVERY_LOGICAL_OPERATORS.includes(node.operator as RecoveryLogicalOperator)) return false;
  if (!Array.isArray(node.children) || node.children.length === 0) return false;

  if (node.operator === RecoveryLogicalOperator.AND) {
    return node.children.every((child) => evaluateNode(facts, child));
  }
  return node.children.some((child) => evaluateNode(facts, child));
};

export const evaluateConditions = (facts: CreanceFacts, conditions: RecoveryConditionNode | unknown): boolean => {
  try {
    return evaluateNode(facts, conditions);
  } catch {
    return false;
  }
};
