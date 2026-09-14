"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Route } from "lucide-react";
import { toast } from "sonner";
import { RoleGate } from "@/components/auth/role-gate";
import { ConditionBuilder } from "@/components/recovery-processes/condition-builder";
import {
  cloneLatestVersion,
  isCreateVersionFormValid,
  nextVersionNumber,
  toCreateVersionInput,
  validateCreateVersionForm,
  type CreateVersionFormErrors,
  type CreateVersionFormValue,
} from "@/components/recovery-processes/create-version-form.utils";
import { StepBuilder } from "@/components/recovery-processes/step-builder";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { createRecoveryProcessVersion, getRecoveryProcess } from "@/lib/api/recovery-processes";
import { useLocale } from "@/lib/i18n/locale-context";
import type { RecoveryProcess } from "@/types/recovery-process";

const emptyErrors = (): CreateVersionFormErrors => ({ conditions: [], steps: [], emptySteps: false });

function CreateVersionForm({ process }: { process: RecoveryProcess }) {
  const { t } = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CreateVersionFormValue>(() => cloneLatestVersion(process.versions));
  const [errors, setErrors] = useState<CreateVersionFormErrors>(emptyErrors);
  const number = nextVersionNumber(process.versions);

  const mutation = useMutation({
    mutationFn: () => createRecoveryProcessVersion(process.id, toCreateVersionInput(form)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recovery-process", process.id] });
      toast.success(t("recoveryProcess.versionCreateSuccess"));
      router.push(`/admin/recovery-processes/${process.id}`);
    },
    onError: (error: Error) => toast.error(error.message || t("recoveryProcess.versionCreateError")),
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutation.isPending) return;
    const nextErrors = validateCreateVersionForm(form);
    setErrors(nextErrors);
    if (!isCreateVersionFormValid(nextErrors)) return;
    mutation.mutate();
  };

  return (
    <form className="space-y-6" onSubmit={submit} noValidate>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm">
            <Route className="size-5" />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t("recoveryProcess.createVersionTitle", { version: number })}</h1>
            <p className="text-sm text-muted-foreground">{process.name}</p>
          </div>
        </div>
        <Button variant="outline" asChild>
          <Link href={`/admin/recovery-processes/${process.id}`}>
            <ArrowLeft className="me-1 size-4" />
            {t("common.back")}
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("recoveryProcess.conditions")}</CardTitle>
          <CardDescription>{t("recoveryProcess.cloneLatestConditions")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ConditionBuilder
            value={form.conditions}
            onChange={(conditions) => setForm((current) => ({ ...current, conditions }))}
            readOnly={mutation.isPending}
            errors={errors.conditions}
            t={t}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("recoveryProcess.steps")}</CardTitle>
          <CardDescription>{t("recoveryProcess.cloneLatestSteps")}</CardDescription>
        </CardHeader>
        <CardContent>
          <StepBuilder
            steps={form.steps}
            onChange={(steps) => setForm((current) => ({ ...current, steps }))}
            readOnly={mutation.isPending}
            errors={errors.steps}
            t={t}
          />
          {errors.emptySteps && <p className="mt-2 text-xs text-destructive">{t("recoveryProcess.stepValidation.emptySteps")}</p>}
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" asChild>
          <Link href={`/admin/recovery-processes/${process.id}`}>{t("common.cancel")}</Link>
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t("recoveryProcess.creatingVersion") : t("recoveryProcess.createVersion")}
        </Button>
      </div>
    </form>
  );
}

function CreateVersionPageContent() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const processQuery = useQuery({
    queryKey: ["recovery-process", id],
    queryFn: () => getRecoveryProcess(id),
  });

  if (processQuery.isLoading) {
    return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (processQuery.isError || !processQuery.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("recoveryProcess.loadDetailError")}</AlertTitle>
        <AlertDescription>{t("common.genericError")}</AlertDescription>
      </Alert>
    );
  }
  return <CreateVersionForm process={processQuery.data} />;
}

export default function CreateRecoveryProcessVersionPage() {
  return (
    <RoleGate action="MANAGE_RECOVERY_PROCESSES">
      <CreateVersionPageContent />
    </RoleGate>
  );
}
