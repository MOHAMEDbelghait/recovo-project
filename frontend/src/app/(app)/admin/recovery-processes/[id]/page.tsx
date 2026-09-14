"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Lock, Plus, Route } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RoleGate } from "@/components/auth/role-gate";
import { ConditionBuilder } from "@/components/recovery-processes/condition-builder";
import {
  createConditionGroup,
  isConditionTreeValid,
  validateConditionTree,
} from "@/components/recovery-processes/condition-builder.utils";
import { StepBuilder } from "@/components/recovery-processes/step-builder";
import {
  areStepsValid,
  stepsToInput,
  validateSteps,
} from "@/components/recovery-processes/step-builder.utils";
import { useLocale } from "@/lib/i18n/locale-context";
import {
  getRecoveryProcess,
  updateRecoveryProcess,
  updateVersionConditions,
  updateVersionSteps,
} from "@/lib/api/recovery-processes";
import { toast } from "sonner";
import type { RecoveryConditionGroup, RecoveryProcessStep, RecoveryProcessUpdateInput, RecoveryProcessVersion } from "@/types/recovery-process";

function RecoveryProcessDetailPageContent() {
  const { t } = useLocale();
  const params = useParams<{ id: string }>();
  const processId = params.id;
  const queryClient = useQueryClient();

  const processQuery = useQuery({
    queryKey: ["recovery-process", processId],
    queryFn: () => getRecoveryProcess(processId),
  });

  const updateProcessMutation = useMutation({
    mutationFn: (input: RecoveryProcessUpdateInput) => updateRecoveryProcess(processId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recovery-process", processId] });
      queryClient.invalidateQueries({ queryKey: ["recovery-processes"] });
    },
    onError: () => {
      toast.error(t("common.genericError"));
    },
  });

  if (processQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (processQuery.isError || !processQuery.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("recoveryProcess.loadDetailError")}</AlertTitle>
        <AlertDescription>{t("common.genericError")}</AlertDescription>
      </Alert>
    );
  }

  const process = processQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm">
              <Route className="size-5" />
            </span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{process.name}</h1>
              <p className="text-sm text-muted-foreground">{process.description}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
          <Badge variant="secondary">
            {t("recoveryProcess.processPriority")}: {process.priority}
          </Badge>
          <Button asChild>
            <Link href={`/admin/recovery-processes/${process.id}/versions/new`}>
              <Plus className="me-1 size-4" />
              {t("recoveryProcess.createVersion")}
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/admin/recovery-processes">
              <ArrowLeft className="me-1 size-4" />
              {t("common.back")}
            </Link>
          </Button>
          <Button
            variant={process.status === "ACTIVE" ? "outline" : "default"}
            onClick={() =>
              updateProcessMutation.mutate({ status: process.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" })
            }
            disabled={updateProcessMutation.isPending}
          >
            {process.status === "ACTIVE" ? t("recoveryProcess.inactive") : t("recoveryProcess.active")}
          </Button>
        </div>
      </div>

      <div className="grid gap-6">
        {process.versions.map((version) => (
          <VersionConditionCard key={version.id} version={version} />
        ))}
        {process.versions.length === 0 && (
          <p className="text-muted-foreground">{t("recoveryProcess.noVersions")}</p>
        )}
      </div>
    </div>
  );
}

interface VersionConditionCardProps {
  version: RecoveryProcessVersion;
}

function VersionConditionCard({ version }: VersionConditionCardProps) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  // The drafts are initialised from the loaded version. After a successful save
  // the query cache is updated with the same payload, so the drafts stay valid.
  const [draftConditions, setDraftConditions] = useState<RecoveryConditionGroup>(
    version.conditions ?? createConditionGroup(),
  );
  const [conditionErrors, setConditionErrors] = useState<ReturnType<typeof validateConditionTree>>([]);
  const [draftSteps, setDraftSteps] = useState<RecoveryProcessStep[]>(() => version.steps ?? []);
  const [stepErrors, setStepErrors] = useState<ReturnType<typeof validateSteps>>([]);

  const isReadOnly = version.isImmutable;

  const saveConditionsMutation = useMutation({
    mutationFn: (conditions: RecoveryConditionGroup) => updateVersionConditions(version.id, { conditions }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recovery-process"] });
      toast.success(t("recoveryProcess.saved"));
      setConditionErrors([]);
    },
    onError: (error: Error) => {
      toast.error(error.message ?? t("recoveryProcess.saveError"));
    },
  });

  const saveStepsMutation = useMutation({
    mutationFn: (steps: RecoveryProcessStep[]) => updateVersionSteps(version.id, { steps: stepsToInput(steps) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recovery-process"] });
      toast.success(t("recoveryProcess.saved"));
      setStepErrors([]);
    },
    onError: (error: Error) => {
      toast.error(error.message ?? t("recoveryProcess.saveError"));
    },
  });

  const handleSaveConditions = () => {
    if (isReadOnly) return;
    const validationErrors = validateConditionTree(draftConditions);
    setConditionErrors(validationErrors);
    if (validationErrors.length > 0) {
      toast.error(t("recoveryProcess.saveError"));
      return;
    }
    saveConditionsMutation.mutate(draftConditions);
  };

  const handleSaveSteps = () => {
    if (isReadOnly) return;
    const validationErrors = validateSteps(draftSteps);
    setStepErrors(validationErrors);
    if (validationErrors.length > 0) {
      toast.error(t("recoveryProcess.saveError"));
      return;
    }
    saveStepsMutation.mutate(draftSteps);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>{t("recoveryProcess.version", { version: version.versionNumber })}</CardTitle>
            <CardDescription className="mt-1">{t("recoveryProcess.conditions")}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {version.isImmutable && (
              <Badge variant="secondary" className="gap-1">
                <Lock className="size-3" />
                {t("recoveryProcess.immutableTitle")}
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {isReadOnly && (
          <Alert>
            <Lock className="size-4" />
            <AlertTitle>{t("recoveryProcess.immutableTitle")}</AlertTitle>
            <AlertDescription>{t("recoveryProcess.immutableReasonUsed")}</AlertDescription>
          </Alert>
        )}

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("recoveryProcess.conditions")}</h3>
          <ConditionBuilder
            value={draftConditions}
            onChange={setDraftConditions}
            readOnly={isReadOnly}
            errors={conditionErrors}
            t={t}
          />
          {!isReadOnly && (
            <div className="flex justify-end">
              <Button
                onClick={handleSaveConditions}
                disabled={saveConditionsMutation.isPending || !isConditionTreeValid(draftConditions)}
              >
                {saveConditionsMutation.isPending ? t("common.loading") : t("common.save")}
              </Button>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("recoveryProcess.steps")}</h3>
          <StepBuilder
            steps={draftSteps}
            onChange={setDraftSteps}
            readOnly={isReadOnly}
            errors={stepErrors}
            t={t}
          />
          {!isReadOnly && (
            <div className="flex justify-end">
              <Button
                onClick={handleSaveSteps}
                disabled={saveStepsMutation.isPending || draftSteps.length === 0 || !areStepsValid(draftSteps)}
              >
                {saveStepsMutation.isPending ? t("common.loading") : t("common.save")}
              </Button>
            </div>
          )}
        </section>
      </CardContent>
    </Card>
  );
}

export default function RecoveryProcessDetailPage() {
  return (
    <RoleGate action="MANAGE_RECOVERY_PROCESSES">
      <RecoveryProcessDetailPageContent />
    </RoleGate>
  );
}
