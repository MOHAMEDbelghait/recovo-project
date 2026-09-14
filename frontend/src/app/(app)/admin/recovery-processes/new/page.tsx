"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Route } from "lucide-react";
import { toast } from "sonner";
import { RoleGate } from "@/components/auth/role-gate";
import { ConditionBuilder } from "@/components/recovery-processes/condition-builder";
import { createConditionGroup } from "@/components/recovery-processes/condition-builder.utils";
import {
  isCreateProcessFormValid,
  toCreateRecoveryProcessInput,
  validateCreateProcessForm,
  type CreateProcessFormErrors,
  type CreateProcessFormValue,
} from "@/components/recovery-processes/create-process-form.utils";
import { StepBuilder } from "@/components/recovery-processes/step-builder";
import { createStep } from "@/components/recovery-processes/step-builder.utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createRecoveryProcess } from "@/lib/api/recovery-processes";
import { useLocale } from "@/lib/i18n/locale-context";

const emptyErrors = (): CreateProcessFormErrors => ({
  conditions: [],
  steps: [],
  emptySteps: false,
});

function CreateRecoveryProcessContent() {
  const { t } = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CreateProcessFormValue>({
    name: "",
    description: "",
    priority: 0,
    conditions: createConditionGroup(),
    steps: [createStep()],
  });
  const [errors, setErrors] = useState<CreateProcessFormErrors>(emptyErrors);

  const createMutation = useMutation({
    mutationFn: createRecoveryProcess,
    onSuccess: (process) => {
      queryClient.invalidateQueries({ queryKey: ["recovery-processes"] });
      toast.success(t("recoveryProcess.createSuccess"));
      router.push(`/admin/recovery-processes/${process.id}`);
    },
    onError: (error: Error) => {
      toast.error(error.message || t("recoveryProcess.createError"));
    },
  });

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (createMutation.isPending) return;
    const nextErrors = validateCreateProcessForm(form);
    setErrors(nextErrors);
    if (!isCreateProcessFormValid(nextErrors)) return;
    createMutation.mutate(toCreateRecoveryProcessInput(form));
  };

  return (
    <form className="space-y-6" onSubmit={handleSubmit} noValidate>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm">
              <Route className="size-5" />
            </span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{t("recoveryProcess.createTitle")}</h1>
              <p className="text-sm text-muted-foreground">{t("recoveryProcess.createSubtitle")}</p>
            </div>
          </div>
        </div>
        <Button variant="outline" asChild>
          <Link href="/admin/recovery-processes">
            <ArrowLeft className="me-1 size-4" />
            {t("common.back")}
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("recoveryProcess.basicInformation")}</CardTitle>
          <CardDescription>{t("recoveryProcess.versionOneExplanation")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="space-y-2">
            <Label htmlFor="process-name">{t("recoveryProcess.name")}</Label>
            <Input
              id="process-name"
              value={form.name}
              maxLength={255}
              disabled={createMutation.isPending}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              aria-invalid={Boolean(errors.name)}
            />
            {errors.name && (
              <p className="text-xs text-destructive">
                {errors.name === "required"
                  ? t("recoveryProcess.createValidation.name.required")
                  : t("recoveryProcess.createValidation.name.tooLong")}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="process-description">{t("recoveryProcess.description")}</Label>
            <Textarea
              id="process-description"
              value={form.description}
              maxLength={2000}
              disabled={createMutation.isPending}
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
              aria-invalid={Boolean(errors.description)}
            />
            {errors.description && <p className="text-xs text-destructive">{t("recoveryProcess.createValidation.description")}</p>}
          </div>
          <div className="max-w-xl space-y-2">
            <Label htmlFor="process-priority">{t("recoveryProcess.processPriority")}</Label>
            <Input
              id="process-priority"
              type="number"
              min={0}
              step={1}
              value={Number.isNaN(form.priority) ? "" : form.priority}
              disabled={createMutation.isPending}
              onChange={(event) => setForm((current) => ({
                ...current,
                priority: event.target.value === "" ? NaN : Number(event.target.value),
              }))}
              aria-invalid={Boolean(errors.priority)}
              className="w-48"
            />
            {errors.priority && <p className="text-xs text-destructive">{t("recoveryProcess.invalidPriority")}</p>}
            <p className="text-xs text-muted-foreground">{t("recoveryProcess.priorityHelp")}</p>
            <p className="text-xs text-muted-foreground">{t("recoveryProcess.priorityExample")}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("recoveryProcess.versionOneConditions")}</CardTitle>
          <CardDescription>{t("recoveryProcess.applyWhen")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ConditionBuilder
            value={form.conditions}
            onChange={(conditions) => setForm((current) => ({ ...current, conditions }))}
            readOnly={createMutation.isPending}
            errors={errors.conditions}
            t={t}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("recoveryProcess.versionOneSteps")}</CardTitle>
          <CardDescription>{t("recoveryProcess.stepsDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <StepBuilder
            steps={form.steps}
            onChange={(steps) => setForm((current) => ({ ...current, steps }))}
            readOnly={createMutation.isPending}
            errors={errors.steps}
            t={t}
          />
          {errors.emptySteps && <p className="mt-2 text-xs text-destructive">{t("recoveryProcess.stepValidation.emptySteps")}</p>}
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" asChild>
          <Link href="/admin/recovery-processes">{t("common.cancel")}</Link>
        </Button>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? t("recoveryProcess.creating") : t("recoveryProcess.create")}
        </Button>
      </div>
    </form>
  );
}

export default function CreateRecoveryProcessPage() {
  return (
    <RoleGate action="MANAGE_RECOVERY_PROCESSES">
      <CreateRecoveryProcessContent />
    </RoleGate>
  );
}
