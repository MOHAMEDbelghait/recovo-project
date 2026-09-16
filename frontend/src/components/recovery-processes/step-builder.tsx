"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Translator } from "@/lib/i18n/t";
import type { RecoveryDurationUnit, RecoveryProcessStep, RecoveryUserActionType } from "@/types/recovery-process";
import { RECOVERY_ACTION_TYPE_LABELS, RECOVERY_DURATION_UNITS, RECOVERY_USER_ACTION_TYPES } from "@/types/recovery-process";
import {
  addStep,
  moveStepDown,
  moveStepUp,
  removeStep,
  type StepValidationError,
} from "./step-builder.utils";

export interface StepBuilderProps {
  steps: RecoveryProcessStep[];
  onChange: (steps: RecoveryProcessStep[]) => void;
  readOnly?: boolean;
  errors?: StepValidationError[];
  t: Translator;
}

export const StepBuilder = ({ steps, onChange, readOnly, errors = [], t }: StepBuilderProps) => {
  const updateStep = (index: number, patch: Partial<RecoveryProcessStep>) => {
    const next = steps.map((step, i) => (i === index ? { ...step, ...patch } : step));
    onChange(next);
  };

  const handleMoveUp = (index: number) => {
    onChange(moveStepUp(steps, index));
  };

  const handleMoveDown = (index: number) => {
    onChange(moveStepDown(steps, index));
  };

  const handleRemove = (index: number) => {
    onChange(removeStep(steps, index));
  };

  const handleAdd = () => {
    onChange(addStep(steps));
  };

  const stepErrors = (index: number) => errors.filter((e) => e.index === index);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {steps.map((step, index) => (
          <StepCard
            key={step.id}
            step={step}
            index={index}
            isFirst={index === 0}
            isLast={index === steps.length - 1}
            readOnly={readOnly}
            errors={stepErrors(index)}
            t={t}
            onChange={(patch) => updateStep(index, patch)}
            onMoveUp={() => handleMoveUp(index)}
            onMoveDown={() => handleMoveDown(index)}
            onRemove={() => handleRemove(index)}
          />
        ))}
      </div>

      {!readOnly && (
        <Button type="button" variant="outline" size="sm" onClick={handleAdd}>
          <Plus className="me-1 size-4" />
          {t("recoveryProcess.addStep")}
        </Button>
      )}
    </div>
  );
};

interface StepCardProps {
  step: RecoveryProcessStep;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  readOnly?: boolean;
  errors: StepValidationError[];
  t: Translator;
  onChange: (patch: Partial<RecoveryProcessStep>) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}

const StepCard = ({
  step,
  index,
  isFirst,
  isLast,
  readOnly,
  errors,
  t,
  onChange,
  onMoveUp,
  onMoveDown,
  onRemove,
}: StepCardProps) => {
  const hasInvalidDuration = errors.some((e) => e.message === "invalidDuration");
  const hasInvalidAction = errors.some((e) => e.message === "invalidAction");

  const updateDuration = (raw: string) => {
    const value = raw === "" ? NaN : Number(raw);
    onChange({ durationValue: value });
  };

  const updateAction = (actionType: RecoveryUserActionType) => {
    onChange({ actionType, actionConfig: null });
  };

  return (
    <div
      className={cn(
        "rounded-lg border p-4",
        errors.length > 0 ? "border-destructive bg-destructive/5" : "border-border bg-card",
      )}
      data-testid={`step-card-${index}`}
    >
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-sm font-semibold">{t("recoveryProcess.step", { step: index + 1 })}</h4>
        {!readOnly && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onMoveUp}
              disabled={isFirst}
              aria-label={t("recoveryProcess.moveUp")}
            >
              <ArrowUp className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onMoveDown}
              disabled={isLast}
              aria-label={t("recoveryProcess.moveDown")}
            >
              <ArrowDown className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onRemove}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label={t("recoveryProcess.remove")}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={`step-${step.id}-action`}>{t("recoveryProcess.action")}</Label>
          <Select
            value={step.actionType}
            onValueChange={(value) => updateAction(value as RecoveryUserActionType)}
            disabled={readOnly}
          >
            <SelectTrigger id={`step-${step.id}-action`} className={cn(hasInvalidAction && "border-destructive")}>
              <SelectValue>{RECOVERY_ACTION_TYPE_LABELS[step.actionType]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {RECOVERY_USER_ACTION_TYPES.map((action) => (
                <SelectItem key={action} value={action}>
                  {RECOVERY_ACTION_TYPE_LABELS[action]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {hasInvalidAction && (
            <p className="text-xs text-destructive">{t("recoveryProcess.stepValidation.invalidAction")}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`step-${step.id}-duration`}>{t("recoveryProcess.duration")}</Label>
          <Input
            id={`step-${step.id}-duration`}
            type="number"
            value={Number.isNaN(step.durationValue) ? "" : String(step.durationValue)}
            onChange={(e) => updateDuration(e.target.value)}
            disabled={readOnly}
            className={cn(hasInvalidDuration && "border-destructive")}
          />
          {hasInvalidDuration && (
            <p className="text-xs text-destructive">{t("recoveryProcess.stepValidation.invalidDuration")}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`step-${step.id}-unit`}>{t("recoveryProcess.durationUnit")}</Label>
          <Select
            value={step.durationUnit}
            onValueChange={(value) => onChange({ durationUnit: value as RecoveryDurationUnit })}
            disabled={readOnly}
          >
            <SelectTrigger id={`step-${step.id}-unit`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RECOVERY_DURATION_UNITS.map((unit) => (
                <SelectItem key={unit} value={unit}>
                  {unit === "DAY" ? t("recoveryProcess.days") : unit}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
};
