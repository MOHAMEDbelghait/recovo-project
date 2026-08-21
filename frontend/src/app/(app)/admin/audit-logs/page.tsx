"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, FilterX } from "lucide-react";
import { RoleGate } from "@/components/auth/role-gate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAuditLog, listAuditLogs } from "@/lib/api/audit-logs";
import { listUsers } from "@/lib/api/users";
import { useLocale } from "@/lib/i18n/locale-context";
import { useTablePageSize } from "@/hooks/use-table-page-size";

const humanize = (value: string) => value.toLowerCase().split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");

function AuditLogsContent() {
  const { t, locale } = useLocale();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("audit-logs", 50);
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const queryParams = { page, limit: pageSize, userId: userId || undefined, action: action.trim() || undefined, entity: entity.trim() || undefined, from: from || undefined, to: to || undefined };
  const logsQuery = useQuery({ queryKey: ["audit-logs", queryParams], queryFn: () => listAuditLogs(queryParams) });
  const usersQuery = useQuery({ queryKey: ["users", "audit-filter"], queryFn: () => listUsers({ page: 1, limit: 100, sortBy: "username", order: "asc" }) });
  const detailQuery = useQuery({ queryKey: ["audit-log", selectedId], queryFn: () => getAuditLog(selectedId!), enabled: Boolean(selectedId) });
  const pagination = logsQuery.data?.pagination;
  const clearFilters = () => { setUserId(""); setAction(""); setEntity(""); setFrom(""); setTo(""); setPage(1); };
  const dateTime = (value: string) => new Intl.DateTimeFormat(locale === "fr" ? "fr-DZ" : "en-GB", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(value));

  return <div className="space-y-5">
    <div><h1 className="text-2xl font-semibold">{t("auditLogs.title")}</h1><p className="text-sm text-muted-foreground">{t("auditLogs.subtitle")}</p></div>
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <Select value={userId || "ALL"} onValueChange={(value) => { setUserId(value === "ALL" ? "" : value); setPage(1); }}><SelectTrigger className="w-full rounded-full"><SelectValue placeholder={t("auditLogs.allUsers")} /></SelectTrigger><SelectContent><SelectItem value="ALL">{t("auditLogs.allUsers")}</SelectItem>{usersQuery.data?.items.map((user) => <SelectItem key={user.id} value={user.id}>{user.username}</SelectItem>)}</SelectContent></Select>
        <Input value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} placeholder={t("auditLogs.action")} className="rounded-full" />
        <Input value={entity} onChange={(event) => { setEntity(event.target.value); setPage(1); }} placeholder={t("auditLogs.entity")} className="rounded-full" />
        <label className="flex items-center gap-2 rounded-full border bg-background px-3 text-xs text-muted-foreground"><span>{t("auditLogs.from")}</span><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="min-w-0 flex-1 bg-transparent py-2 text-foreground outline-none" /></label>
        <label className="flex items-center gap-2 rounded-full border bg-background px-3 text-xs text-muted-foreground"><span>{t("auditLogs.to")}</span><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="min-w-0 flex-1 bg-transparent py-2 text-foreground outline-none" /></label>
      </div>
      <Button variant="outline" size="sm" className="rounded-full" onClick={clearFilters}><FilterX className="size-4" />{t("auditLogs.clearFilters")}</Button>
    </div>
    {logsQuery.isError && <Alert variant="destructive"><AlertDescription>{logsQuery.error instanceof Error ? logsQuery.error.message : t("auditLogs.loadError")}</AlertDescription></Alert>}
    {logsQuery.isLoading ? <div className="space-y-2">{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div> : <div className="overflow-hidden rounded-xl border bg-card"><Table><TableHeader><TableRow><TableHead>{t("auditLogs.date")}</TableHead><TableHead>{t("auditLogs.user")}</TableHead><TableHead>{t("auditLogs.action")}</TableHead><TableHead>{t("auditLogs.entity")}</TableHead><TableHead>{t("auditLogs.entityId")}</TableHead><TableHead>{t("auditLogs.ipAddress")}</TableHead><TableHead className="w-12" /></TableRow></TableHeader><TableBody>{logsQuery.data?.items.length === 0 && <TableRow><TableCell colSpan={7} className="h-28 text-center text-muted-foreground">{t("auditLogs.noLogs")}</TableCell></TableRow>}{logsQuery.data?.items.map((log) => <TableRow key={log.id} className="cursor-pointer" onClick={() => setSelectedId(log.id)}><TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(log.createdAt)}</TableCell><TableCell className="font-medium">{log.username ?? "—"}</TableCell><TableCell><Badge variant={log.action === "CREANCE_VIEWED_OTHER_USER" ? "destructive" : "secondary"}>{humanize(log.action)}</Badge></TableCell><TableCell>{log.entity}</TableCell><TableCell className="max-w-48 truncate font-mono text-xs">{log.entityId ?? "—"}</TableCell><TableCell className="font-mono text-xs">{log.ipAddress ?? "—"}</TableCell><TableCell><Button variant="ghost" size="icon" aria-label={t("auditLogs.details")} onClick={(event) => { event.stopPropagation(); setSelectedId(log.id); }}><Eye className="size-4" /></Button></TableCell></TableRow>)}</TableBody></Table></div>}
    {pagination && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3"><div className="flex items-center gap-2 text-sm text-muted-foreground"><span>{t("common.pageSize")}</span><Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value)); setPage(1); }}><SelectTrigger className="h-8 w-24 rounded-full"><SelectValue /></SelectTrigger><SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0">{[10, 20, 50, 100].map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent></Select></div><div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={!pagination.hasPrevious} onClick={() => setPage((value) => value - 1)}>{t("auditLogs.previous")}</Button><span className="text-sm text-muted-foreground">{t("auditLogs.page", { page, totalPages: Math.max(pagination.totalPages, 1) })}</span><Button variant="outline" size="sm" disabled={!pagination.hasNext} onClick={() => setPage((value) => value + 1)}>{t("auditLogs.next")}</Button></div></div>}
    <Dialog open={Boolean(selectedId)} onOpenChange={(open) => { if (!open) setSelectedId(null); }}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{t("auditLogs.details")}</DialogTitle><DialogDescription>{detailQuery.data ? humanize(detailQuery.data.action) : t("common.loading")}</DialogDescription></DialogHeader>{detailQuery.isError && <Alert variant="destructive"><AlertDescription>{t("auditLogs.detailsError")}</AlertDescription></Alert>}{detailQuery.data && <div className="grid gap-4 sm:grid-cols-2"><Detail label={t("auditLogs.date")} value={dateTime(detailQuery.data.createdAt)} /><Detail label={t("auditLogs.user")} value={detailQuery.data.username ?? "—"} /><Detail label={t("auditLogs.action")} value={detailQuery.data.action} /><Detail label={t("auditLogs.entity")} value={detailQuery.data.entity} /><Detail label={t("auditLogs.entityId")} value={detailQuery.data.entityId ?? "—"} /><Detail label={t("auditLogs.ipAddress")} value={detailQuery.data.ipAddress ?? "—"} /><Detail label={t("auditLogs.requestId")} value={detailQuery.data.requestId ?? "—"} /><Detail label={t("auditLogs.userAgent")} value={detailQuery.data.userAgent ?? "—"} wide /><div className="sm:col-span-2"><div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{t("auditLogs.payload")}</div><pre className="max-h-72 overflow-auto rounded-lg bg-muted p-3 text-xs">{detailQuery.data.payload ? JSON.stringify(detailQuery.data.payload, null, 2) : "—"}</pre></div></div>}</DialogContent></Dialog>
  </div>;
}

function Detail({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return <div className={wide ? "sm:col-span-2" : undefined}><div className="text-xs font-semibold uppercase text-muted-foreground">{label}</div><div className="mt-1 break-all text-sm">{value}</div></div>;
}

export default function AuditLogsPage() {
  return <RoleGate action="VIEW_AUDIT_LOGS"><AuditLogsContent /></RoleGate>;
}
