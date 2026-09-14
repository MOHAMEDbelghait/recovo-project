"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, Route } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleGate } from "@/components/auth/role-gate";
import { useLocale } from "@/lib/i18n/locale-context";
import { listRecoveryProcesses } from "@/lib/api/recovery-processes";

function RecoveryProcessesPageContent() {
  const { t } = useLocale();
  const processesQuery = useQuery({
    queryKey: ["recovery-processes"],
    queryFn: listRecoveryProcesses,
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm">
              <Route className="size-5" />
            </span>
            <h1 className="translate-y-0.5 text-2xl font-bold tracking-tight">{t("recoveryProcess.title")}</h1>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{t("recoveryProcess.subtitle")}</p>
        </div>
        <Button asChild>
          <Link href="/admin/recovery-processes/new">
            <Plus className="me-1 size-4" />
            {t("recoveryProcess.create")}
          </Link>
        </Button>
      </div>

      {processesQuery.isError && (
        <Alert variant="destructive">
          <AlertTitle>{t("recoveryProcess.loadError")}</AlertTitle>
          <AlertDescription>{t("common.genericError")}</AlertDescription>
        </Alert>
      )}

      {processesQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("recoveryProcess.name")}</TableHead>
                <TableHead>{t("recoveryProcess.processPriority")}</TableHead>
                <TableHead>{t("recoveryProcess.status")}</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {processesQuery.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                    {t("recoveryProcess.noProcesses")}
                  </TableCell>
                </TableRow>
              )}
              {processesQuery.data?.map((process) => (
                <TableRow key={process.id}>
                  <TableCell className="font-medium">{process.name}</TableCell>
                  <TableCell>{process.priority}</TableCell>
                  <TableCell>
                    <Badge variant={process.status === "ACTIVE" ? "outline" : "destructive"}>
                      {process.status === "ACTIVE" ? t("recoveryProcess.active") : t("recoveryProcess.inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/admin/recovery-processes/${process.id}`}
                      className="text-sm text-primary hover:underline"
                    >
                      {t("common.edit")}
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

export default function RecoveryProcessesPage() {
  return (
    <RoleGate action="MANAGE_RECOVERY_PROCESSES">
      <RecoveryProcessesPageContent />
    </RoleGate>
  );
}
