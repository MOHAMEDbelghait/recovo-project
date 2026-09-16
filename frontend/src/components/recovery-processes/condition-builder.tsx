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
  formatConditionSummary,
  isConditionTreeValid,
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
  const summary = isConditionTreeValid(value) && value.children.length > 0 ? formatConditionSummary(value, t) : null;

  return (
    <div className="space-y-4">
      <ConditionGroup
        node={value}
        path={[]}
        onChange={(next) => onChange(next as RecoveryConditionGroup)}
        readOnly={readOnly}
        errors={errors}
        isRoot
        t={t}
      />
      {summary && (
        <div className="rounded-md border border-border bg-muted/30 p-3">
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("recoveryProcess.conditionSummary")}
          </h4>
          <p className="text-sm leading-relaxed text-foreground">{summary}</p>
        </div>
      )}
    </div>
  );
};

interface ConditionGroupProps {
  node: RecoveryConditionGroup;
  path: Path;
  onChange: (node: RecoveryConditionGroup) => void;
  readOnly?: boolean;
  errors: ValidationError[];
  isRoot?: boolean;
  onRemove?: () => void;
  t: Translator;
}

const ConditionGroup = ({ node, path, onChange, readOnly, errors, isRoot, onRemove, t }: ConditionGroupProps) => {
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
        "rounded-md border p-3",
        !isRoot && "ml-4 border-l-2 border-l-muted-foreground/30 bg-muted/20",
        hasError ? "border-destructive bg-destructive/5" : "border-border bg-card",
      )}
      data-testid={`condition-group-${pathKey || "root"}`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {isRoot && (
          <span className="text-sm text-muted-foreground">{t("recoveryProcess.match")}</span>
        )}
        <Select
          value={node.operator}
          onValueChange={(value) => updateOperator(value as RecoveryLogicalOperator)}
          disabled={readOnly}
        >
          <SelectTrigger
            className="h-7 w-20 text-xs font-semibold"
            aria-label={t("recoveryProcess.conditionMatchMode")}
          >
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
        {isRoot && (
          <span className="text-sm text-muted-foreground">{t("recoveryProcess.ofFollowingConditions")}</span>
        )}
        {!isRoot && onRemove && !readOnly && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ms-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onRemove}
            aria-label={t("recoveryProcess.remove")}
          >
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>

      <p className="mb-3 text-xs text-muted-foreground">
        {node.operator === "AND"
          ? t("recoveryProcess.allConditionsHelp")
          : t("recoveryProcess.anyConditionsHelp")}
      </p>

      {node.children.length === 0 && (
        <div className="rounded border border-dashed border-border px-4 py-6 text-center">
          <p className="mb-2 text-sm text-muted-foreground">{t("recoveryProcess.noConditions")}</p>
          {!readOnly && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={addCondition}>
                <Plus className="me-1 size-3.5" />
                {t("recoveryProcess.addCondition")}
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={addGroup}>
                <Plus className="me-1 size-3.5" />
                {t("recoveryProcess.addGroup")}
              </Button>
            </div>
          )}
        </div>
      )}

      {hasError && (
        <p className="mb-2 text-xs text-destructive">{t("recoveryProcess.validation.emptyGroup")}</p>
      )}

      <div className="space-y-2">
        {node.children.map((child, index) => {
          const childPath = [...path, index];
          if (isGroup(child)) {
            return (
              <ConditionGroup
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
            <ConditionRow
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
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={addCondition}>
            <Plus className="me-1 size-3.5" />
            {t("recoveryProcess.addCondition")}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={addGroup}>
            <Plus className="me-1 size-3.5" />
            {t("recoveryProcess.addGroup")}
          </Button>
        </div>
      )}
    </div>
  );
};

interface ConditionRowProps {
  node: Extract<RecoveryConditionNode, { type: "condition" }>;
  path: Path;
  onChange: (node: Extract<RecoveryConditionNode, { type: "condition" }>) => void;
  readOnly?: boolean;
  errors: ValidationError[];
  onRemove?: () => void;
  t: Translator;
}

const ConditionRow = ({ node, path, onChange, readOnly, errors, onRemove, t }: ConditionRowProps) => {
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

  const fieldLabel = (field: RecoveryConditionField) => {
    if (field === "AMOUNT") return t("recoveryProcess.fieldAmount");
    if (field === "UNPAID_INVOICE_COUNT") return t("recoveryProcess.fieldUnpaidInvoiceCount");
    if (field === "CUSTOMER_TYPE") return t("recoveryProcess.fieldCustomerType");
    return t("recoveryProcess.fieldAccountHasPhone");
  };

  const valueControl = () => {
    if (node.field === "CUSTOMER_TYPE") {
      return (
        <Select
          value={typeof node.value === "string" ? node.value : undefined}
          onValueChange={(value) => updateValue(value)}
          disabled={readOnly}
        >
          <SelectTrigger
            className={cn("h-8 w-40 text-xs", hasValueError && "border-destructive")}
            aria-label={t("recoveryProcess.value")}
          >
            <SelectValue placeholder={t("recoveryProcess.customerTypeLabel")} />
          </SelectTrigger>
          <SelectContent>
            {CLIENT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {type === "INDIVIDUAL"
                  ? t("recoveryProcess.customerType.individual")
                  : t("recoveryProcess.customerType.organization")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    if (node.field === "ACCOUNT_HAS_PHONE") {
      return (
        <Select
          value={String(node.value)}
          onValueChange={(value) => updateValue(value)}
          disabled={readOnly}
        >
          <SelectTrigger
            className={cn("h-8 w-28 text-xs", hasValueError && "border-destructive")}
            aria-label={t("recoveryProcess.value")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="true">{t("common.yes")}</SelectItem>
            <SelectItem value="false">{t("common.no")}</SelectItem>
          </SelectContent>
        </Select>
      );
    }

    return (
      <Input
        type="number"
        value={typeof node.value === "number" && !Number.isNaN(node.value) ? String(node.value) : ""}
        onChange={(e) => updateValue(e.target.value)}
        disabled={readOnly}
        className={cn("h-8 w-32 text-xs", hasValueError && "border-destructive")}
        aria-label={t("recoveryProcess.value")}
      />
    );
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-md border p-2 sm:flex-row sm:items-start",
        fieldErrors.length > 0 ? "border-destructive bg-destructive/5" : "border-border bg-background",
      )}
      data-testid={`condition-leaf-${pathKey}`}
    >
      <div className="flex flex-1 flex-wrap items-start gap-2">
        <div className="flex flex-col gap-1">
          <Select
            value={node.field}
            onValueChange={(value) => updateField(value as RecoveryConditionField)}
            disabled={readOnly}
          >
            <SelectTrigger
              className={cn("h-8 w-44 text-xs", hasFieldError && "border-destructive")}
              aria-label={t("recoveryProcess.field")}
            >
              <SelectValue placeholder={t("recoveryProcess.field")} />
            </SelectTrigger>
            <SelectContent>
              {RECOVERY_CONDITION_FIELDS.map((field) => (
                <SelectItem key={field} value={field}>
                  {fieldLabel(field)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {hasFieldError && (
            <span className="text-xs text-destructive">{t("recoveryProcess.validation.missingField")}</span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <Select
            value={node.operator}
            onValueChange={(value) => updateOperator(value as RecoveryConditionOperator)}
            disabled={readOnly}
          >
            <SelectTrigger
              className={cn("h-8 w-20 text-xs", hasOperatorError && "border-destructive")}
              aria-label={t("recoveryProcess.operator")}
            >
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
          {hasOperatorError && (
            <span className="text-xs text-destructive">{t("recoveryProcess.validation.missingOperator")}</span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          {valueControl()}
          {hasValueError && (
            <span className="text-xs text-destructive">{t("recoveryProcess.validation.invalidValue")}</span>
          )}
        </div>
      </div>

      {!readOnly && onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="self-end text-destructive hover:bg-destructive/10 hover:text-destructive sm:self-center"
          onClick={onRemove}
          aria-label={t("recoveryProcess.remove")}
        >
          <Trash2 className="size-3.5" />
        </Button>
      )}
    </div>
  );
};
