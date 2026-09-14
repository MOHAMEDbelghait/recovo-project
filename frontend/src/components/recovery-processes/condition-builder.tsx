"use client";

import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Translator } from "@/lib/i18n/t";
import type {
  ClientType,
  RecoveryConditionField,
  RecoveryConditionGroup,
  RecoveryConditionNode,
  RecoveryConditionOperator,
  RecoveryLogicalOperator,
} from "@/types/recovery-process";
import {
  CLIENT_TYPES,
  RECOVERY_CONDITION_FIELDS,
  RECOVERY_CONDITION_OPERATORS,
  RECOVERY_LOGICAL_OPERATORS,
} from "@/types/recovery-process";
import type { ValidationError } from "./condition-builder.utils";
import {
  addConditionAtPath,
  addGroupAtPath,
  isGroup,
  removeNodeAtPath,
  updateNodeAtPath,
} from "./condition-builder.utils";

type Path = number[];

export interface ConditionBuilderProps {
  value: RecoveryConditionGroup;
  onChange: (value: RecoveryConditionGroup) => void;
  readOnly?: boolean;
  errors?: ValidationError[];
  t: Translator;
}

const joinPath = (path: Path) => path.join(".");

export const ConditionBuilder = ({ value, onChange, readOnly, errors = [], t }: ConditionBuilderProps) => {
  return (
    <GroupNode
      node={value}
      path={[]}
      onChange={(next) => onChange(next as RecoveryConditionGroup)}
      readOnly={readOnly}
      errors={errors}
      isRoot
      t={t}
    />
  );
};

interface GroupNodeProps {
  node: RecoveryConditionGroup;
  path: Path;
  onChange: (node: RecoveryConditionGroup) => void;
  readOnly?: boolean;
  errors: ValidationError[];
  isRoot?: boolean;
  onRemove?: () => void;
  t: Translator;
}

const GroupNode = ({ node, path, onChange, readOnly, errors, isRoot, onRemove, t }: GroupNodeProps) => {
  const pathKey = joinPath(path);
  const groupErrors = errors.filter((e) => e.path.length === path.length && joinPath(e.path) === pathKey);
  const hasError = groupErrors.some((e) => e.message === "emptyGroup");

  const updateOperator = (operator: RecoveryLogicalOperator) => {
    onChange({ ...node, operator });
  };

  const addCondition = () => {
    onChange(addConditionAtPath(node, []));
  };

  const addGroup = () => {
    onChange(addGroupAtPath(node, []));
  };

  const updateChild = (index: number, child: RecoveryConditionNode) => {
    onChange(updateNodeAtPath(node, [index], () => child));
  };

  const removeChild = (index: number) => {
    onChange(removeNodeAtPath(node, [index]));
  };

  return (
    <div
      className={cn(
        "rounded-lg border p-4",
        hasError ? "border-destructive bg-destructive/5" : "border-border bg-card",
      )}
      data-testid={`condition-group-${pathKey || "root"}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <Select
              value={node.operator}
              onValueChange={(value) => updateOperator(value as RecoveryLogicalOperator)}
              disabled={readOnly}
            >
              <SelectTrigger className="w-24" aria-label={t("recoveryProcess.conditionMatchMode")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RECOVERY_LOGICAL_OPERATORS.map((op) => (
                  <SelectItem key={op} value={op}>
                    {op === "AND" ? t("recoveryProcess.all") : t("recoveryProcess.any")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span>{t("recoveryProcess.ofFollowingConditions")}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {node.operator === "AND"
              ? t("recoveryProcess.allConditionsHelp")
              : t("recoveryProcess.anyConditionsHelp")}
          </p>
        </div>

        {!isRoot && onRemove && !readOnly && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onRemove}
            aria-label={t("recoveryProcess.remove")}
          >
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>

      {node.children.length === 0 && (
        <div className="rounded-md border border-dashed px-4 py-6 text-center">
          <p className="mb-3 text-sm text-muted-foreground">{t("recoveryProcess.noConditions")}</p>
          {!readOnly && (
            <Button type="button" variant="outline" size="sm" onClick={addCondition}>
              <Plus className="me-1 size-4" />
              {t("recoveryProcess.addCondition")}
            </Button>
          )}
        </div>
      )}

      {hasError && (
        <p className="mb-2 text-xs text-destructive">{t("recoveryProcess.validation.emptyGroup")}</p>
      )}

      <div className="space-y-3">
        {node.children.map((child, index) => {
          const childPath = [...path, index];
          if (isGroup(child)) {
            return (
              <GroupNode
                key={childPath.join(".")}
                node={child}
                path={childPath}
                onChange={(next) => updateChild(index, next)}
                readOnly={readOnly}
                errors={errors}
                onRemove={() => removeChild(index)}
                t={t}
              />
            );
          }
          return (
            <ConditionLeafNode
              key={childPath.join(".")}
              node={child}
              path={childPath}
              onChange={(next) => updateChild(index, next)}
              readOnly={readOnly}
              errors={errors}
              onRemove={() => removeChild(index)}
              t={t}
            />
          );
        })}
      </div>

      {!readOnly && node.children.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={addCondition}>
            <Plus className="me-1 size-4" />
            {t("recoveryProcess.addCondition")}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={addGroup}>
            <Plus className="me-1 size-4" />
            {t("recoveryProcess.addConditionGroup")}
          </Button>
        </div>
      )}
    </div>
  );
};

interface ConditionLeafNodeProps {
  node: Extract<RecoveryConditionNode, { type: "condition" }>;
  path: Path;
  onChange: (node: Extract<RecoveryConditionNode, { type: "condition" }>) => void;
  readOnly?: boolean;
  errors: ValidationError[];
  onRemove?: () => void;
  t: Translator;
}

const ConditionLeafNode = ({ node, path, onChange, readOnly, errors, onRemove, t }: ConditionLeafNodeProps) => {
  const pathKey = joinPath(path);
  const fieldErrors = errors.filter((e) => joinPath(e.path) === pathKey);
  const hasFieldError = fieldErrors.some((e) => e.message === "missingField");
  const hasOperatorError = fieldErrors.some((e) => e.message === "missingOperator");
  const hasValueError = fieldErrors.some((e) => e.message === "invalidValue");

  const updateField = (field: RecoveryConditionField) => {
    onChange({
      ...node,
      field,
      value: field === "CUSTOMER_TYPE"
        ? "INDIVIDUAL"
        : field === "ACCOUNT_HAS_PHONE"
          ? false
          : Number.NaN,
    });
  };

  const updateOperator = (operator: RecoveryConditionOperator) => {
    onChange({ ...node, operator });
  };

  const updateValue = (raw: string) => {
    if (node.field === "CUSTOMER_TYPE") {
      onChange({ ...node, value: raw as ClientType });
      return;
    }
    if (node.field === "ACCOUNT_HAS_PHONE") {
      onChange({ ...node, value: raw === "true" });
      return;
    }
    const value = raw === "" ? NaN : Number(raw);
    onChange({ ...node, value });
  };

  return (
    <div
      className={cn(
        "flex flex-wrap items-start gap-2 rounded-md border p-2",
        fieldErrors.length > 0 ? "border-destructive bg-destructive/5" : "border-border bg-background",
      )}
      data-testid={`condition-leaf-${pathKey}`}
    >
      <div className="flex flex-col gap-1">
        <Select
          value={node.field}
          onValueChange={(value) => updateField(value as RecoveryConditionField)}
          disabled={readOnly}
        >
          <SelectTrigger className={cn("w-56", hasFieldError && "border-destructive")} aria-label={t("recoveryProcess.field")}>
            <SelectValue placeholder={t("recoveryProcess.field")} />
          </SelectTrigger>
          <SelectContent>
            {RECOVERY_CONDITION_FIELDS.map((field) => (
              <SelectItem key={field} value={field}>
                {field === "AMOUNT"
                  ? t("recoveryProcess.fieldAmount")
                  : field === "UNPAID_INVOICE_COUNT"
                    ? t("recoveryProcess.fieldUnpaidInvoiceCount")
                    : field === "CUSTOMER_TYPE"
                      ? t("recoveryProcess.fieldCustomerType")
                      : t("recoveryProcess.fieldAccountHasPhone")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasFieldError && <span className="text-xs text-destructive">{t("recoveryProcess.validation.missingField")}</span>}
      </div>

      <div className="flex flex-col gap-1">
        <Select
          value={node.operator}
          onValueChange={(value) => updateOperator(value as RecoveryConditionOperator)}
          disabled={readOnly}
        >
          <SelectTrigger className={cn("w-20", hasOperatorError && "border-destructive")} aria-label={t("recoveryProcess.operator")}>
            <SelectValue placeholder={t("recoveryProcess.operator")} />
          </SelectTrigger>
          <SelectContent>
            {RECOVERY_CONDITION_OPERATORS.map((op) => (
              <SelectItem key={op} value={op}>
                {op}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasOperatorError && <span className="text-xs text-destructive">{t("recoveryProcess.validation.missingOperator")}</span>}
      </div>

      <div className="flex flex-col gap-1">
        {node.field === "CUSTOMER_TYPE" ? (
          <Select
            value={typeof node.value === "string" ? node.value : undefined}
            onValueChange={(value) => updateValue(value)}
            disabled={readOnly}
          >
            <SelectTrigger className={cn("w-40", hasValueError && "border-destructive")} aria-label={t("recoveryProcess.value")}>
              <SelectValue placeholder={t("recoveryProcess.customerTypeLabel")} />
            </SelectTrigger>
            <SelectContent>
              {CLIENT_TYPES.map((type) => {
                const label =
                  type === "INDIVIDUAL"
                    ? t("recoveryProcess.customerType.individual")
                    : t("recoveryProcess.customerType.organization");
                return (
                  <SelectItem key={type} value={type}>
                    {label}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        ) : node.field === "ACCOUNT_HAS_PHONE" ? (
          <Select
            value={String(node.value)}
            onValueChange={(value) => updateValue(value)}
            disabled={readOnly}
          >
            <SelectTrigger className={cn("w-40", hasValueError && "border-destructive")} aria-label={t("recoveryProcess.value")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{t("common.yes")}</SelectItem>
              <SelectItem value="false">{t("common.no")}</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Input
            type="number"
            value={typeof node.value === "number" && !Number.isNaN(node.value) ? String(node.value) : ""}
            onChange={(e) => updateValue(e.target.value)}
            disabled={readOnly}
            className={cn("w-32", hasValueError && "border-destructive")}
            aria-label={t("recoveryProcess.value")}
          />
        )}
        {hasValueError && <span className="text-xs text-destructive">{t("recoveryProcess.validation.invalidValue")}</span>}
      </div>

      {!readOnly && onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="mt-0.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={onRemove}
          aria-label={t("recoveryProcess.remove")}
        >
          <Trash2 className="size-4" />
        </Button>
      )}
    </div>
  );
};
