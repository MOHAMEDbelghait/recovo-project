import {
  RecoveryConditionField,
  RecoveryConditionOperator,
  RecoveryLogicalOperator,
} from "../../constants/recoveryProcess.js";
import type { ClientType } from "../../entities/Client.js";
import type {
  RecoveryConditionLeaf,
  RecoveryConditionGroup,
  RecoveryConditionNode,
} from "./recovery-processes.types.js";

export interface CreanceFacts {
  amount: number;
  unpaidInvoiceCount: number;
  customerType: ClientType;
}

const getFieldValue = (facts: CreanceFacts, field: RecoveryConditionField): number | ClientType => {
  switch (field) {
    case RecoveryConditionField.AMOUNT:
      return facts.amount;
    case RecoveryConditionField.UNPAID_INVOICE_COUNT:
      return facts.unpaidInvoiceCount;
    case RecoveryConditionField.CUSTOMER_TYPE:
      return facts.customerType;
    default:
      throw new Error(`Unsupported recovery condition field: ${field}`);
  }
};

/**
 * Numeric comparisons are only valid for numeric fields. Customer type is a
 * string, so > / >= / < / <= always evaluate to false for that field. This
 * prevents accidental string comparison while still allowing equality checks.
 */
const compare = (
  left: number | ClientType,
  right: number | ClientType,
  operator: RecoveryConditionOperator,
): boolean => {
  if (typeof left === "string" || typeof right === "string") {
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
  }
};

const evaluateLeaf = (facts: CreanceFacts, condition: RecoveryConditionLeaf): boolean => {
  const left = getFieldValue(facts, condition.field);
  const right = condition.value;
  return compare(left, right, condition.operator);
};

const evaluateGroup = (facts: CreanceFacts, group: RecoveryConditionGroup): boolean => {
  const results = group.children.map((child) => evaluateNode(facts, child));
  if (group.operator === RecoveryLogicalOperator.AND) {
    return results.every(Boolean);
  }
  return results.some(Boolean);
};

const evaluateNode = (facts: CreanceFacts, node: RecoveryConditionNode): boolean => {
  if (node.type === "condition") {
    return evaluateLeaf(facts, node);
  }
  return evaluateGroup(facts, node);
};

export const evaluateConditions = (facts: CreanceFacts, group: RecoveryConditionGroup): boolean =>
  evaluateGroup(facts, group);
