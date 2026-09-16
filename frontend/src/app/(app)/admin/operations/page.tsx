"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowRight, CheckCircle2, CircleAlert, CircleMinus, LoaderCircle, Play, Settings2, Upload, XCircle } from "lucide-react";
import { RoleGate } from "@/components/auth/role-gate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { runRelanceScheduler, type RelanceRunSummary } from "@/lib/api/relance-scheduler";
import { ImportExcelDialog } from "@/components/clients/import-excel-dialog";
import { PaymentImportDialog, statusLabelKeys, statusTone } from "@/components/payment/payment-import-dialog";
import { useLocale } from "@/lib/i18n/locale-context";
import { cn } from "@/lib/utils";
import type { BillingImportResult } from "@/lib/api/billing-import";
import type { PaymentImportResult } from "@/types/payment";
import type { ReactNode } from "react";



function OperationsContent() {
  const { t } = useLocale();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [summary, setSummary] = useState<RelanceRunSummary | null>(null);
  const [billingSummary, setBillingSummary] = useState<BillingImportResult | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [paymentSummary, setPaymentSummary] = useState<PaymentImportResult | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: runRelanceScheduler,
    onSuccess: (result) => {
      setSummary(result);
      setConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: ["creance"] });
      queryClient.invalidateQueries({ queryKey: ["creances"] });
      queryClient.invalidateQueries({ queryKey: ["client"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });
  const unchanged = summary ? Math.max(0, summary.checked - summary.advanced - summary.failed) : 0;

  return <div className="space-y-6">
    <div><div className="flex items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm"><Settings2 className="size-5" /></span><h1 className="translate-y-0.5 text-2xl font-bold tracking-tight">{t("operations.title")}</h1></div><p className="mt-2 text-sm text-muted-foreground">{t("operations.subtitle")}</p></div>

    <section className="rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Upload className="size-4 text-red-600" />
            {t("importExcel.dialogTitle")}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("importExcel.dialogDescription")}</p>
        </div>
        <ImportExcelDialog onResult={setBillingSummary} onError={setBillingError} />
      </div>
      <div className="space-y-4 p-5">
        <BillingFileRequirements />
        {billingError && <Alert variant="destructive"><XCircle className="size-4" /><AlertDescription>{billingError}</AlertDescription></Alert>}
        {billingSummary && <BillingResultCard result={billingSummary} />}
      </div>
    </section>

    <section className="rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Upload className="size-4 text-red-600" />
            {t("paymentImport.title")}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("paymentImport.subtitle")}</p>
        </div>
        <PaymentImportDialog onResult={setPaymentSummary} onError={setPaymentError} />
      </div>
      <div className="space-y-4 p-5">
        <PaymentFileRequirements />
        {paymentError && <Alert variant="destructive"><XCircle className="size-4" /><AlertDescription>{paymentError}</AlertDescription></Alert>}
        {paymentSummary && <PaymentResultCard result={paymentSummary} />}
      </div>
    </section>

    <section className="rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5"><div><h2 className="flex items-center gap-2 font-semibold"><Activity className="size-4 text-red-600" />{t("operations.schedulerTitle")}</h2><p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("operations.schedulerDescription")}</p></div><Button onClick={() => setConfirmOpen(true)} disabled={mutation.isPending}><Play className="size-4" />{mutation.isPending ? t("operations.running") : t("operations.runNow")}</Button></div>
      <div className="p-5"><div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200"><CircleAlert className="mt-0.5 size-4 shrink-0" /><p>{t("operations.noProviderWarning")}</p></div></div>
    </section>

    {mutation.isError && <Alert variant="destructive"><XCircle className="size-4" /><AlertDescription>{mutation.error instanceof Error ? mutation.error.message : t("operations.runFailed")}</AlertDescription></Alert>}

    {summary && <section className="overflow-hidden rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-5"><div><h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4 text-emerald-600" />{t("operations.resultTitle")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("operations.resultDescription", { count: summary.checked })}</p></div><Button asChild variant="outline"><Link href="/admin/audit-logs">{t("operations.viewAuditLogs")}<ArrowRight className="size-4" /></Link></Button></div><div className="grid gap-3 p-5 sm:grid-cols-3"><Outcome icon={<CheckCircle2 className="size-5" />} value={summary.advanced} label={t("operations.receivablesAdvanced")} tone="success" /><Outcome icon={<CircleMinus className="size-5" />} value={unchanged} label={t("operations.alreadyUpToDate")} /><Outcome icon={<XCircle className="size-5" />} value={summary.failed} label={t("operations.runFailures")} tone={summary.failed > 0 ? "danger" : undefined} /></div><div className="border-t"><div className="grid grid-cols-3 bg-muted/55 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><span>{t("operations.processVersion")}</span><span>{t("operations.checked")}</span><span>{t("operations.advanced")}</span></div>{Object.entries(summary.byVersion).map(([versionId, counts]) => <div key={versionId} className="grid grid-cols-3 items-center border-t px-5 py-3 text-sm first:border-t-0"><div className="min-w-0 space-y-0.5"><div className="truncate font-medium" title={counts.processName}>{counts.processName} <span className="text-muted-foreground">V{counts.versionNumber}</span></div><div className="font-mono text-[10px] text-muted-foreground truncate" title={versionId}>{versionId}</div></div><span className="font-mono">{counts.checked}</span><span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">{counts.advanced}</span></div>)}</div></section>}

    <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}><DialogContent><DialogHeader><DialogTitle>{t("operations.confirmTitle")}</DialogTitle><DialogDescription>{t("operations.confirmDescription")}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={mutation.isPending}>{t("common.cancel")}</Button><Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Play className="size-4" />}{mutation.isPending ? t("operations.running") : t("operations.confirmRun")}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}

function ColumnPill({ children }: { children: ReactNode }) {
  return <code className="rounded border bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">{children}</code>;
}

function BillingFileRequirements() {
  const { t } = useLocale();
  return <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground"><p className="font-medium text-foreground">{t("importExcel.fileRequirements")}</p><p className="mt-1.5"><span className="font-semibold text-foreground">{t("importExcel.fileType")}</span> · {t("importExcel.requiredColumns")}: <ColumnPill>custcode</ColumnPill> · <ColumnPill>cs_type</ColumnPill> · <ColumnPill>Tot_Facture_In</ColumnPill> · <ColumnPill>Nbre_Facture_Impayer</ColumnPill></p></div>;
}

function PaymentFileRequirements() {
  const { t } = useLocale();
  return <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground"><p className="font-medium text-foreground">{t("paymentImport.fileRequirements")}</p><p className="mt-1.5"><span className="font-semibold text-foreground">{t("paymentImport.filenamePattern")}</span>: <ColumnPill>FI119_TRAITE_POS_YYYYMMDD.csv/.xlsx</ColumnPill> · {t("paymentImport.example")}: <ColumnPill>FI119_TRAITE_POS_20260902.csv</ColumnPill></p><p className="mt-1.5">{t("paymentImport.requiredColumns")}: <ColumnPill>grand_compte</ColumnPill> · <ColumnPill>date_payment</ColumnPill> · <ColumnPill>montant_payer</ColumnPill></p></div>;
}

function BillingResultCard({ result }: { result: BillingImportResult }) {
  const { t } = useLocale();
  return <Card><CardContent className="p-5"><h3 className="mb-3 font-semibold">{t("importExcel.resultTitle")}</h3><ResultField label={t("importExcel.recordsProcessed")} value={String(result.recordsProcessed)} /><ResultField label={t("importExcel.recordsSkipped")} value={String(result.recordsSkipped)} /><ResultField label={t("importExcel.clientsCreated")} value={String(result.clientsCreated)} /><ResultField label={t("importExcel.accountsCreated")} value={String(result.accountsCreated)} /><ResultField label={t("importExcel.accountsUpdated")} value={String(result.accountsUpdated)} /><ResultField label={t("importExcel.creancesCreated")} value={String(result.creancesCreated)} /><ResultField label={t("importExcel.creancesUpdated")} value={String(result.creancesUpdated)} /><ResultField label={t("importExcel.multiCreanceAccountsFound")} value={String(result.multiCreanceAccountsFound)} /></CardContent></Card>;
}

function PaymentResultCard({ result }: { result: PaymentImportResult }) {
  const { t } = useLocale();
  return <Card><CardContent className="p-5"><h3 className="mb-3 font-semibold">{t("paymentImport.resultTitle")}</h3><ResultField label={t("paymentImport.file")} value={result.filename} /><ResultField label={t("paymentImport.date")} value={result.fileDate} /><ResultField label={t("paymentImport.status")} value={<span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", statusTone[result.status])}>{t(statusLabelKeys[result.status])}</span>} /><ResultField label={t("paymentImport.recordsProcessed")} value={String(result.recordsProcessed)} /><ResultField label={t("paymentImport.recordsImported")} value={String(result.recordsImported)} /><ResultField label={t("paymentImport.recordsUnmatched")} value={String(result.recordsUnmatched)} /><ResultField label={t("paymentImport.recordsFailed")} value={String(result.recordsFailed)} /><ResultField label={t("paymentImport.recordsWithoutActiveCreance")} value={String(result.recordsWithoutActiveCreance)} /></CardContent></Card>;
}

function ResultField({ label, value }: { label: string; value: ReactNode }) {
  return <div className="flex items-center justify-between gap-4 py-2 text-sm"><span className="text-muted-foreground">{label}</span><span className="font-medium">{value}</span></div>;
}

function Outcome({ icon, label, value, tone }: { icon: ReactNode; label: string; value: number; tone?: "success" | "danger" }) {
  const toneClass = tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" : tone === "danger" ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200" : "border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200";
  return <div className={`flex items-center gap-3 rounded-xl border p-4 ${toneClass}`}><span className="shrink-0">{icon}</span><div><div className="text-2xl font-bold">{value}</div><div className="text-sm font-medium">{label}</div></div></div>;
}

export default function OperationsPage() {
  return <RoleGate action="RUN_RELANCE_SCHEDULER"><OperationsContent /></RoleGate>;
}
