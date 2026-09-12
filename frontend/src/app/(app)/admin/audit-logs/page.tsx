"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowUpRight, CalendarDays, Database, Eye, FilterX, ShieldCheck, UserRound } from "lucide-react";
import { RoleGate } from "@/components/auth/role-gate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAuditLog, listAuditLogs } from "@/lib/api/audit-logs";
import { listAllUsers } from "@/lib/api/users";
import { useLocale } from "@/lib/i18n/locale-context";
import { useTablePageSize } from "@/hooks/use-table-page-size";

const humanize = (value: string) => value.toLowerCase().split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
const pillTrigger = "h-9 w-full rounded-full border bg-background px-3.5 shadow-none focus:ring-red-500/15";

const AUDIT_ACTIONS = [
  "AUTH_LOGIN", "AUTH_LOGIN_FAILED", "AUTH_LOGOUT", "USER_CREATED", "USER_UPDATED", "USER_DEACTIVATED",
  "CLIENT_CREATED", "CLIENT_UPDATED", "CREANCE_CREATED", "CREANCE_STATUS_CHANGED", "WRITE_OFF_APPLIED",
  "CREANCE_REASSIGNED", "CREANCE_VIEWED_OTHER_USER", "BULK_CREANCE_REASSIGNED", "RELANCE_STEP_ADVANCED",
  "RELANCE_STEP_MANUALLY_SET", "INTERACTION_LOGGED", "BILLING_SYNC_COMPLETED", "BILLING_SYNC_FAILED",
  "FILE_UPLOADED", "FILE_DOWNLOADED",
] as const;

const AUDIT_ACTION_LABELS: Record<(typeof AUDIT_ACTIONS)[number], { en: string; fr: string }> = {
  AUTH_LOGIN: { en: "Signed in", fr: "Connexion réussie" },
  AUTH_LOGIN_FAILED: { en: "Sign-in failed", fr: "Échec de connexion" },
  AUTH_LOGOUT: { en: "Signed out", fr: "Déconnexion" },
  USER_CREATED: { en: "User created", fr: "Utilisateur créé" },
  USER_UPDATED: { en: "User profile updated", fr: "Profil utilisateur modifié" },
  USER_DEACTIVATED: { en: "User deactivated", fr: "Utilisateur désactivé" },
  CLIENT_CREATED: { en: "Client created", fr: "Client créé" },
  CLIENT_UPDATED: { en: "Client updated", fr: "Client modifié" },
  CREANCE_CREATED: { en: "Receivable created", fr: "Créance créée" },
  CREANCE_STATUS_CHANGED: { en: "Receivable status changed", fr: "Statut de la créance modifié" },
  WRITE_OFF_APPLIED: { en: "Receivable written off", fr: "Créance passée en perte" },
  CREANCE_REASSIGNED: { en: "Receivable reassigned", fr: "Créance réassignée" },
  CREANCE_VIEWED_OTHER_USER: { en: "Viewed another agent’s receivable", fr: "Créance d’un autre agent consultée" },
  BULK_CREANCE_REASSIGNED: { en: "Multiple receivables reassigned", fr: "Plusieurs créances réassignées" },
  RELANCE_STEP_ADVANCED: { en: "Recovery step advanced automatically", fr: "Étape de relance avancée automatiquement" },
  RELANCE_STEP_MANUALLY_SET: { en: "Recovery step changed manually", fr: "Étape de relance modifiée manuellement" },
  INTERACTION_LOGGED: { en: "Interaction recorded", fr: "Interaction enregistrée" },
  BILLING_SYNC_COMPLETED: { en: "Billing sync completed", fr: "Synchronisation de facturation terminée" },
  BILLING_SYNC_FAILED: { en: "Billing sync failed", fr: "Échec de la synchronisation de facturation" },
  FILE_UPLOADED: { en: "Document uploaded", fr: "Document téléversé" },
  FILE_DOWNLOADED: { en: "Document downloaded", fr: "Document téléchargé" },
};

const AUDIT_ENTITIES = ["USER", "CREANCE", "INTERACTION", "BILLING_SYNC", "CREANCE_DOCUMENT"] as const;

const actionBadgeClass = (action: string): string => {
  if (["AUTH_LOGIN_FAILED", "BILLING_SYNC_FAILED", "CREANCE_VIEWED_OTHER_USER"].includes(action)) {
    return "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/35 dark:text-red-300";
  }
  if (["WRITE_OFF_APPLIED", "CREANCE_REASSIGNED", "BULK_CREANCE_REASSIGNED", "RELANCE_STEP_MANUALLY_SET", "USER_DEACTIVATED"].includes(action)) {
    return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-300";
  }
  if (["AUTH_LOGIN", "BILLING_SYNC_COMPLETED", "FILE_UPLOADED", "USER_CREATED", "CLIENT_CREATED", "CREANCE_CREATED"].includes(action)) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-300";
  }
  if (["RELANCE_STEP_ADVANCED", "INTERACTION_LOGGED", "FILE_DOWNLOADED", "AUTH_LOGOUT"].includes(action)) {
    return "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/35 dark:text-blue-300";
  }
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300";
};

function AuditLogsContent() {
  const { t, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("audit-logs", 100);
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const queryParams = { page, limit: pageSize, userId: userId || undefined, action: action.trim() || undefined, entity: entity.trim() || undefined, from: from || undefined, to: to || undefined };
  const logsQuery = useQuery({ queryKey: ["audit-logs", queryParams], queryFn: () => listAuditLogs(queryParams) });
  const usersQuery = useQuery({ queryKey: ["users", "all"], queryFn: listAllUsers });
  const detailQuery = useQuery({ queryKey: ["audit-log", selectedId], queryFn: () => getAuditLog(selectedId!), enabled: Boolean(selectedId) });
  const pagination = logsQuery.data?.pagination;
  const activeFilterCount = [userId, action, entity, from, to].filter(Boolean).length;
  const clearFilters = () => { setUserId(""); setAction(""); setEntity(""); setFrom(""); setTo(""); setPage(1); };
  const dateTime = (value: string) => new Intl.DateTimeFormat(locale === "fr" ? "fr-DZ" : "en-GB", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(value));
  const actionLabel = (value: string) => AUDIT_ACTION_LABELS[value as keyof typeof AUDIT_ACTION_LABELS]?.[locale] ?? humanize(value);

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><div className="flex items-center gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm"><ShieldCheck className="size-5" /></div><h1 className="translate-y-0.5 text-2xl font-bold tracking-tight">{t("auditLogs.title")}</h1></div><p className="mt-2 text-sm text-muted-foreground">{t("auditLogs.subtitle")}</p></div>{pagination && <div className="rounded-full border bg-card px-4 py-2 text-sm text-muted-foreground"><span className="font-semibold text-foreground">{pagination.total}</span> {t("auditLogs.entries")}</div>}</div>
    <div>
      <div className="grid items-center gap-2 md:grid-cols-2 xl:grid-cols-[220px_320px_220px_175px_175px_auto]">
        <Select value={userId || "ALL"} onValueChange={(value) => { setUserId(value === "ALL" ? "" : value); setPage(1); }}><SelectTrigger className={pillTrigger}><span className="flex min-w-0 items-center gap-1.5"><UserRound className="size-4 shrink-0 text-muted-foreground" /><span className="truncate font-semibold">{userId ? usersQuery.data?.find((user) => user.id === userId)?.username ?? t("auditLogs.allUsers") : t("auditLogs.allUsers")}</span></span></SelectTrigger><SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0"><SelectItem value="ALL">{t("auditLogs.allUsers")}</SelectItem>{usersQuery.data?.map((user) => <SelectItem key={user.id} value={user.id}>{user.username}</SelectItem>)}</SelectContent></Select>
        <Select value={action || "ALL"} onValueChange={(value) => { setAction(value === "ALL" ? "" : value); setPage(1); }}><SelectTrigger className={pillTrigger}><span className="flex min-w-0 items-center gap-1.5"><Activity className="size-4 shrink-0 text-muted-foreground" /><span className="truncate font-semibold">{action ? actionLabel(action) : t("auditLogs.allActions")}</span></span></SelectTrigger><SelectContent position="popper" className="max-h-80 w-(--radix-select-trigger-width) min-w-0"><SelectItem value="ALL">{t("auditLogs.allActions")}</SelectItem>{AUDIT_ACTIONS.map((value) => <SelectItem key={value} value={value}>{actionLabel(value)}</SelectItem>)}</SelectContent></Select>
        <Select value={entity || "ALL"} onValueChange={(value) => { setEntity(value === "ALL" ? "" : value); setPage(1); }}><SelectTrigger className={pillTrigger}><span className="flex min-w-0 items-center gap-1.5"><Database className="size-4 shrink-0 text-muted-foreground" /><span className="truncate font-semibold">{entity ? humanize(entity) : t("auditLogs.allEntities")}</span></span></SelectTrigger><SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0"><SelectItem value="ALL">{t("auditLogs.allEntities")}</SelectItem>{AUDIT_ENTITIES.map((value) => <SelectItem key={value} value={value}>{humanize(value)}</SelectItem>)}</SelectContent></Select>
        <label className={pillTrigger + " flex items-center gap-2 text-xs text-muted-foreground"}><CalendarDays className="size-4 shrink-0" /><span>{t("auditLogs.from")}</span><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="min-w-0 flex-1 bg-transparent py-2 text-foreground outline-none" /></label>
        <label className={pillTrigger + " flex items-center gap-2 text-xs text-muted-foreground"}><CalendarDays className="size-4 shrink-0" /><span>{t("auditLogs.to")}</span><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="min-w-0 flex-1 bg-transparent py-2 text-foreground outline-none" /></label>
        <Button size="sm" className="h-9 whitespace-nowrap rounded-full bg-red-600 px-4 text-white hover:bg-red-700 xl:justify-self-end" onClick={clearFilters} disabled={activeFilterCount === 0}><FilterX className="size-4" />{t("auditLogs.clearFilters")}{activeFilterCount > 0 && <span className="flex size-4 items-center justify-center rounded-full bg-white text-[10px] font-semibold text-red-600">{activeFilterCount}</span>}</Button>
      </div>
    </div>
    {logsQuery.isError && <Alert variant="destructive"><AlertDescription>{logsQuery.error instanceof Error ? logsQuery.error.message : t("auditLogs.loadError")}</AlertDescription></Alert>}
    {logsQuery.isLoading ? <div className="space-y-2">{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div> : <div className="overflow-hidden rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]"><Table><TableHeader className="bg-muted/55"><TableRow><TableHead>{t("auditLogs.date")}</TableHead><TableHead>{t("auditLogs.user")}</TableHead><TableHead>{t("auditLogs.action")}</TableHead><TableHead>{t("auditLogs.entity")}</TableHead><TableHead>{t("auditLogs.ipAddress")}</TableHead><TableHead className="w-12" /></TableRow></TableHeader><TableBody>{logsQuery.data?.items.length === 0 && <TableRow><TableCell colSpan={6} className="h-32 text-center text-muted-foreground">{t("auditLogs.noLogs")}</TableCell></TableRow>}{logsQuery.data?.items.map((log) => <TableRow key={log.id} role="button" tabIndex={0} aria-label={`View details for ${actionLabel(log.action)} by ${log.username ?? "—"} on ${dateTime(log.createdAt)}`} className="cursor-pointer transition-colors hover:bg-red-50/50 dark:hover:bg-red-950/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2" onClick={() => setSelectedId(log.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(log.id); } }}><TableCell className="whitespace-nowrap text-sm text-muted-foreground">{dateTime(log.createdAt)}</TableCell><TableCell><div className="flex items-center gap-2"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white">{(log.username ?? "?").charAt(0).toUpperCase()}</span><span className="font-semibold">{log.username ?? "—"}</span></div></TableCell><TableCell><Badge variant="outline" className={`whitespace-nowrap ${actionBadgeClass(log.action)}`}>{actionLabel(log.action)}</Badge></TableCell><TableCell>{log.entity === "CREANCE" && log.entityId ? <Link href={`/creances/${log.entityId}`} onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:border-red-300 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{humanize(log.entity)}</span><ArrowUpRight className="size-3" /></Link> : <span className="rounded-full border bg-background px-2.5 py-1 text-xs font-semibold">{humanize(log.entity)}</span>}</TableCell><TableCell className="font-mono text-xs text-muted-foreground">{log.ipAddress ?? "—"}</TableCell><TableCell><Button variant="ghost" size="icon" aria-label={t("auditLogs.details")} onClick={(event) => { event.stopPropagation(); setSelectedId(log.id); }}><Eye className="size-4" /></Button></TableCell></TableRow>)}</TableBody></Table></div>}
    {pagination && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><div className="flex items-center gap-2 text-sm text-muted-foreground"><span>{t("common.pageSize")}</span><Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value)); setPage(1); }}><SelectTrigger className="h-9 w-20"><SelectValue /></SelectTrigger><SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0">{[50, 100].map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent></Select></div><div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={!pagination.hasPrevious} onClick={() => setPage((value) => value - 1)}>{t("auditLogs.previous")}</Button><span className="text-sm text-muted-foreground">{t("auditLogs.page", { page, totalPages: Math.max(pagination.totalPages, 1) })}</span><Button variant="outline" size="sm" disabled={!pagination.hasNext} onClick={() => setPage((value) => value + 1)}>{t("auditLogs.next")}</Button></div></div>}
    <Dialog open={Boolean(selectedId)} onOpenChange={(open) => { if (!open) setSelectedId(null); }}><DialogContent className="max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>{t("auditLogs.details")}</DialogTitle><DialogDescription>{detailQuery.data ? actionLabel(detailQuery.data.action) : t("common.loading")}</DialogDescription></DialogHeader>{detailQuery.isError && <Alert variant="destructive"><AlertDescription>{t("auditLogs.detailsError")}</AlertDescription></Alert>}{detailQuery.data && <div className="grid gap-4 md:grid-cols-3"><Detail label={t("auditLogs.date")} value={dateTime(detailQuery.data.createdAt)} /><Detail label={t("auditLogs.user")} value={detailQuery.data.username ?? "—"} /><Detail label={t("auditLogs.action")} value={actionLabel(detailQuery.data.action)} /><Detail label={t("auditLogs.entity")} value={detailQuery.data.entity} /><Detail label={t("auditLogs.entityId")} value={detailQuery.data.entityId ?? "—"} href={detailQuery.data.entity === "CREANCE" && detailQuery.data.entityId ? `/creances/${detailQuery.data.entityId}` : undefined} /><Detail label={t("auditLogs.ipAddress")} value={detailQuery.data.ipAddress ?? "—"} /><Detail label={t("auditLogs.requestId")} value={detailQuery.data.requestId ?? "—"} /><Detail label={t("auditLogs.userAgent")} value={detailQuery.data.userAgent ?? "—"} /><PayloadDetails payload={detailQuery.data.payload} /></div>}</DialogContent></Dialog>
  </div>;
}

function Detail({ label, value, wide = false, href }: { label: string; value: string; wide?: boolean; href?: string }) {
  return <div className={wide ? "md:col-span-3" : undefined}><div className="text-xs font-semibold uppercase text-muted-foreground">{label}</div>{href ? <Link href={href} className="mt-1 inline-flex items-center gap-1 break-all text-sm font-semibold text-red-600 hover:underline"><span>{value}</span><ArrowUpRight className="size-3 shrink-0" /></Link> : <div className="mt-1 break-all text-sm">{value}</div>}</div>;
}

const PAYLOAD_LABELS: Record<string, { en: string; fr: string }> = {
  oldStatus: { en: "Previous status", fr: "Ancien statut" },
  newStatus: { en: "New status", fr: "Nouveau statut" },
  previousAssignedUserId: { en: "Previous assignee ID", fr: "ID de l’ancien agent" },
  newAssignedUserId: { en: "New assignee ID", fr: "ID du nouvel agent" },
  assignedUserId: { en: "Assigned user ID", fr: "ID de l’utilisateur assigné" },
  oldStepIndex: { en: "Previous recovery step", fr: "Ancienne étape de relance" },
  newStepIndex: { en: "New recovery step", fr: "Nouvelle étape de relance" },
  track: { en: "Recovery track", fr: "Parcours de relance" },
  reason: { en: "Reason", fr: "Motif" },
  username: { en: "Username", fr: "Nom d’utilisateur" },
  role: { en: "Role", fr: "Rôle" },
  fileName: { en: "File name", fr: "Nom du fichier" },
  type: { en: "Interaction type", fr: "Type d’interaction" },
  hasPromise: { en: "Payment promise", fr: "Promesse de paiement" },
  triggeredBy: { en: "Triggered by", fr: "Déclenché par" },
  creanceId: { en: "Receivable ID", fr: "ID de la créance" },
  creanceIds: { en: "Affected receivables", fr: "Créances concernées" },
  previousAssignedUserIds: { en: "Previous assignments", fr: "Assignations précédentes" },
};

function PayloadDetails({ payload }: { payload: Record<string, unknown> | null }) {
  const { locale, t } = useLocale();
  const language = locale === "fr" ? "fr" : "en";
  const entries = Object.entries(payload ?? {});
  const label = (key: string) => PAYLOAD_LABELS[key]?.[language] ?? humanize(key);
  const value = (key: string, raw: unknown): string => {
    if (raw === null || raw === undefined || raw === "") return "—";
    if (typeof raw === "boolean") return raw ? t("common.yes") : t("common.no");
    if (Array.isArray(raw)) return t("auditLogs.receivablesCount", { count: raw.length });
    if (typeof raw === "object") return t("auditLogs.assignmentsCount", { count: Object.keys(raw).length });
    if (["oldStatus", "newStatus", "reason", "role", "type", "triggeredBy"].includes(key)) return humanize(String(raw));
    if (["oldStepIndex", "newStepIndex"].includes(key)) return t("auditLogs.step", { step: Number(raw) + 1 });
    return String(raw);
  };

  return <>
    <div className="md:col-span-3">
      <div className="mb-3 text-xs font-semibold uppercase text-muted-foreground">{t("auditLogs.changeDetails")}</div>
      {entries.length === 0 ? <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">—</div> : <div className="grid gap-3 md:grid-cols-3">{entries.map(([key, raw]) => { const href = key === "creanceId" && typeof raw === "string" ? `/creances/${raw}` : undefined; return <div key={key} className="rounded-lg border bg-muted/25 p-3"><div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label(key)}</div>{href ? <Link href={href} className="mt-1 inline-flex items-center gap-1 break-all text-sm font-semibold text-red-600 hover:underline"><span>{value(key, raw)}</span><ArrowUpRight className="size-3 shrink-0" /></Link> : <div className="mt-1 break-all text-sm font-medium">{value(key, raw)}</div>}</div>; })}</div>}
    </div>
    <details className="group md:col-span-3 rounded-lg border bg-muted/20">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold">{t("auditLogs.technicalDetails")}</summary>
      <pre className="max-h-72 max-w-full overflow-y-auto whitespace-pre-wrap break-all border-t bg-muted p-3 text-xs">{payload ? JSON.stringify(payload, null, 2) : "—"}</pre>
    </details>
  </>;
}

export default function AuditLogsPage() {
  return <RoleGate action="VIEW_AUDIT_LOGS"><AuditLogsContent /></RoleGate>;
}
