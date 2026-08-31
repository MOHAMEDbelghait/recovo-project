"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Activity, ArrowRight, CheckCircle2, CircleAlert, CircleMinus, LoaderCircle, Play, Settings2, Upload, XCircle } from "lucide-react";
import { RoleGate } from "@/components/auth/role-gate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { runRelanceScheduler, type RelanceRunSummary, type RelanceTrackLetter } from "@/lib/api/relance-scheduler";
import { ImportExcelDialog } from "@/components/clients/import-excel-dialog";
import { PaymentImportDialog } from "@/components/payment/payment-import-dialog";
import { useLocale } from "@/lib/i18n/locale-context";

const TRACKS: RelanceTrackLetter[] = ["A", "B", "C", "D"];

function OperationsContent() {
  const { t } = useLocale();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [summary, setSummary] = useState<RelanceRunSummary | null>(null);
  const mutation = useMutation({
    mutationFn: runRelanceScheduler,
    onSuccess: (result) => { setSummary(result); setConfirmOpen(false); },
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
      </div>
      <div className="p-5">
        <ImportExcelDialog />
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
      </div>
      <div className="p-5">
        <PaymentImportDialog />
      </div>
    </section>

    <section className="rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5"><div><h2 className="flex items-center gap-2 font-semibold"><Activity className="size-4 text-red-600" />{t("operations.schedulerTitle")}</h2><p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("operations.schedulerDescription")}</p></div><Button onClick={() => setConfirmOpen(true)} disabled={mutation.isPending}><Play className="size-4" />{mutation.isPending ? t("operations.running") : t("operations.runNow")}</Button></div>
      <div className="p-5"><div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200"><CircleAlert className="mt-0.5 size-4 shrink-0" /><p>{t("operations.noProviderWarning")}</p></div></div>
    </section>

    {mutation.isError && <Alert variant="destructive"><XCircle className="size-4" /><AlertDescription>{mutation.error instanceof Error ? mutation.error.message : t("operations.runFailed")}</AlertDescription></Alert>}

    {summary && <section className="overflow-hidden rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-5"><div><h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4 text-emerald-600" />{t("operations.resultTitle")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("operations.resultDescription", { count: summary.checked })}</p></div><Button asChild variant="outline"><Link href="/admin/audit-logs">{t("operations.viewAuditLogs")}<ArrowRight className="size-4" /></Link></Button></div><div className="grid gap-3 p-5 sm:grid-cols-3"><Outcome icon={<CheckCircle2 className="size-5" />} value={summary.advanced} label={t("operations.receivablesAdvanced")} tone="success" /><Outcome icon={<CircleMinus className="size-5" />} value={unchanged} label={t("operations.alreadyUpToDate")} /><Outcome icon={<XCircle className="size-5" />} value={summary.failed} label={t("operations.runFailures")} tone={summary.failed > 0 ? "danger" : undefined} /></div><div className="border-t"><div className="grid grid-cols-3 bg-muted/55 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><span>{t("operations.track")}</span><span>{t("operations.checked")}</span><span>{t("operations.advanced")}</span></div>{TRACKS.map((track) => <div key={track} className="grid grid-cols-3 items-center border-t px-5 py-3 text-sm first:border-t-0"><span className="font-semibold">{t("operations.trackName", { track })}</span><span className="font-mono">{summary.byTrack[track].checked}</span><span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">{summary.byTrack[track].advanced}</span></div>)}</div></section>}

    <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}><DialogContent><DialogHeader><DialogTitle>{t("operations.confirmTitle")}</DialogTitle><DialogDescription>{t("operations.confirmDescription")}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={mutation.isPending}>{t("common.cancel")}</Button><Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Play className="size-4" />}{mutation.isPending ? t("operations.running") : t("operations.confirmRun")}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}

function Outcome({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone?: "success" | "danger" }) {
  const toneClass = tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" : tone === "danger" ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200" : "border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200";
  return <div className={`flex items-center gap-3 rounded-xl border p-4 ${toneClass}`}><span className="shrink-0">{icon}</span><div><div className="text-2xl font-bold">{value}</div><div className="text-sm font-medium">{label}</div></div></div>;
}

export default function OperationsPage() {
  return <RoleGate action="RUN_RELANCE_SCHEDULER"><OperationsContent /></RoleGate>;
}
