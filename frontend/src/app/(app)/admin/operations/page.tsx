"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Activity, ArrowRight, CheckCircle2, CircleAlert, LoaderCircle, Play, Settings2, XCircle } from "lucide-react";
import { RoleGate } from "@/components/auth/role-gate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { runRelanceScheduler, type RelanceRunSummary, type RelanceTrackLetter } from "@/lib/api/relance-scheduler";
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

  return <div className="space-y-6">
    <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-red-600 text-white"><Settings2 className="size-5" /></span><div><h1 className="text-2xl font-bold tracking-tight">{t("operations.title")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("operations.subtitle")}</p></div></div>

    <section className="rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5"><div><h2 className="flex items-center gap-2 font-semibold"><Activity className="size-4 text-red-600" />{t("operations.schedulerTitle")}</h2><p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("operations.schedulerDescription")}</p></div><Button onClick={() => setConfirmOpen(true)} disabled={mutation.isPending}><Play className="size-4" />{mutation.isPending ? t("operations.running") : t("operations.runNow")}</Button></div>
      <div className="p-5"><div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"><CircleAlert className="mt-0.5 size-4 shrink-0" /><p>{t("operations.noProviderWarning")}</p></div></div>
    </section>

    {mutation.isError && <Alert variant="destructive"><XCircle className="size-4" /><AlertDescription>{mutation.error instanceof Error ? mutation.error.message : t("operations.runFailed")}</AlertDescription></Alert>}

    {summary && <section className="overflow-hidden rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]"><div className="flex items-center justify-between border-b p-5"><div><h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4 text-emerald-600" />{t("operations.resultTitle")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("operations.resultDescription")}</p></div><Button asChild variant="outline"><Link href="/admin/audit-logs">{t("operations.viewAuditLogs")}<ArrowRight className="size-4" /></Link></Button></div><div className="grid gap-3 p-5 sm:grid-cols-3"><Metric label={t("operations.checked")} value={summary.checked} /><Metric label={t("operations.advanced")} value={summary.advanced} tone="success" /><Metric label={t("operations.failed")} value={summary.failed} tone={summary.failed > 0 ? "danger" : undefined} /></div><div className="border-t"><div className="grid grid-cols-3 bg-muted/55 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><span>{t("operations.track")}</span><span>{t("operations.checked")}</span><span>{t("operations.advanced")}</span></div>{TRACKS.map((track) => <div key={track} className="grid grid-cols-3 items-center border-t px-5 py-3 text-sm first:border-t-0"><span className="font-semibold">{t("operations.trackName", { track })}</span><span className="font-mono">{summary.byTrack[track].checked}</span><span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">{summary.byTrack[track].advanced}</span></div>)}</div></section>}

    <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}><DialogContent><DialogHeader><DialogTitle>{t("operations.confirmTitle")}</DialogTitle><DialogDescription>{t("operations.confirmDescription")}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={mutation.isPending}>{t("common.cancel")}</Button><Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Play className="size-4" />}{mutation.isPending ? t("operations.running") : t("operations.confirmRun")}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: "success" | "danger" }) {
  const toneClass = tone === "success" ? "text-emerald-700 dark:text-emerald-300" : tone === "danger" ? "text-red-700 dark:text-red-300" : "text-foreground";
  return <div className="rounded-xl border bg-background p-4"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div><div className={`mt-2 text-2xl font-bold ${toneClass}`}>{value}</div></div>;
}

export default function OperationsPage() {
  return <RoleGate action="RUN_RELANCE_SCHEDULER"><OperationsContent /></RoleGate>;
}
