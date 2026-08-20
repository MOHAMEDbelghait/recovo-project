"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronDown, ChevronRight, Download, FileText, Search, UserRound } from "lucide-react";
import { getAccount } from "@/lib/api/accounts";
import { getClient } from "@/lib/api/clients";
import { bulkAssignCreances, exportCreances, getCreance, listCreances, type CreanceExportFormat } from "@/lib/api/creances";
import { listUsers } from "@/lib/api/users";
import { CreanceDocuments } from "@/components/creance/creance-documents";
import { CreanceActions, InteractionsPanel } from "@/components/recovery/creance-workflow";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { resolveNamePair } from "@/lib/client-name";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import type { AccountCreanceItem } from "@/types/account";
import type { ClientCreanceItem } from "@/types/client";
import type { CreanceFull, CreanceStatus, RelanceActionLabel, RelanceActor, RelanceProgressStep } from "@/types/creance";
import { UserRole } from "@/types/user";
import type { MessageKey } from "@/lib/i18n/t";
import { useTablePageSize } from "@/hooks/use-table-page-size";

const ACTION_KEYS: Record<RelanceActionLabel, MessageKey> = {
  COLLECT_DATA_DES: "recovery.actionCollectData", REMINDER_MAIL_CALL: "recovery.actionMailCall",
  REMINDER_MAIL_CALL_2: "recovery.actionMailCall2", REMINDER_LETTER: "recovery.actionLetter",
  REMINDER_LETTER_1: "recovery.actionLetter1", REMINDER_LETTER_2: "recovery.actionLetter2",
  REMINDER_SMS: "recovery.actionSms", REMINDER_SMS_2: "recovery.actionSms2",
  INITIATE_AMICABLE_RECOVERY: "recovery.actionAmicable", REFRESH_CONTACT_LIST: "recovery.actionRefreshContacts",
  NOTICE_SERVED_BY_BAILIFF: "recovery.actionBailiff", LEGAL_ACTION: "recovery.actionLegal",
};

const ACTOR_KEYS: Partial<Record<RelanceActor, MessageKey>> = {
  ALGERIE_POSTE: "recovery.actorPost", COLLECTION_AGENCY: "recovery.actorCollectionAgency", LAWYER: "recovery.actorLawyer",
};

const STATUS_CLASSES: Record<CreanceStatus, string> = {
  PENDING: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  IN_PROGRESS: "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300",
  PROMISED: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  PAID: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  DISPUTED: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
  LEGAL: "bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900",
  UNRECOVERED: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
};

const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <section className={cn("rounded-xl border bg-card p-5 shadow-sm shadow-slate-950/[0.02]", className)}>{children}</section>
);

const StatusPill = ({ status }: { status: CreanceStatus | null }) => {
  const { t } = useLocale();
  return status ? (
  <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", STATUS_CLASSES[status])}>
    <span className="size-1.5 rounded-full bg-current" />{t(`status.${status}`)}
  </span>
) : <span className="text-sm text-muted-foreground">—</span>;
};

const Metric = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
  <div className={cn("min-w-24 rounded-xl border bg-card px-4 py-3 text-center", accent && "border-red-600 bg-red-600 text-white")}>
    <div className={cn("text-[10px] font-semibold uppercase", accent ? "text-white/75" : "text-muted-foreground")}>{label}</div>
    <div className="mt-1 font-mono text-lg font-bold">{value}</div>
  </div>
);

const Info = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div><div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div><div className="mt-1 text-sm font-medium">{value || "—"}</div></div>
);

const Loading = () => <div className="space-y-3">{[1, 2, 3, 4].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-muted" />)}</div>;
const ErrorState = ({ message }: { message?: string }) => { const { t } = useLocale(); return <Card className="border-destructive/30 text-sm text-destructive">{message ?? t("recovery.loadError")}</Card>; };
const assignedLabel = (id: string | null, unassigned: string) => id ? `Agent ${id.slice(0, 6)}` : unassigned;

const PaginationControls = ({ page, pageSize, totalPages, hasPrevious, hasNext, onPageChange, onPageSizeChange }: { page: number; pageSize: number; totalPages: number; hasPrevious: boolean; hasNext: boolean; onPageChange: (page: number) => void; onPageSizeChange: (size: number) => void }) => {
  const { t } = useLocale();
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
    <label className="flex items-center gap-2 text-sm text-muted-foreground">{t("common.pageSize")}<select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))} className="h-8 rounded-md border bg-background px-2 text-foreground"><option value="10">10</option><option value="20">20</option><option value="50">50</option><option value="100">100</option></select></label>
    <div className="flex items-center gap-3"><Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={!hasPrevious}>{t("clients.previous")}</Button><span className="text-sm text-muted-foreground">{t("clients.page", { page, totalPages: Math.max(totalPages, 1) })}</span><Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={!hasNext}>{t("clients.next")}</Button></div>
  </div>;
};

type NestedCreance = ClientCreanceItem | AccountCreanceItem;

function CreanceRows({ items, expandable = false }: { items: NestedCreance[]; expandable?: boolean }) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState<string | null>(null);
  return <Card className="overflow-hidden p-0">
    <div className="grid grid-cols-[1.25fr_1fr_1fr_1fr_1fr_24px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      <span>{t("recovery.file")}</span><span>{t("recovery.amount")}</span><span>{t("recovery.status")}</span><span>{t("recovery.assigned")}</span><span>{t("recovery.synced")}</span><span />
    </div>
    {items.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">{t("recovery.noReceivables")}</div>}
    {items.map((item) => <div key={item.id} className="border-b last:border-0">
      <div className="grid grid-cols-[1.25fr_1fr_1fr_1fr_1fr_24px] items-center gap-3 px-4 py-3.5 hover:bg-red-50/50 dark:hover:bg-red-950/10">
        <Link href={`/creances/${item.id}`} className="font-mono text-sm font-semibold hover:text-red-600">{item.reference ?? "—"}</Link>
        <span className="font-mono text-sm font-semibold">{formatAmount(item.amount)}</span>
        <StatusPill status={item.status} />
        <span className="truncate text-sm">{assignedLabel(item.assignedUserId, t("recovery.unassignedAgent"))}</span>
        <span className="text-sm text-muted-foreground">{formatDate(item.lastSyncedAt)}</span>
        {expandable ? <button onClick={() => setExpanded(expanded === item.id ? null : item.id)} aria-label={t("recovery.showDetails")}><ChevronDown className={cn("size-4 transition", expanded === item.id && "rotate-180")} /></button> : <Link href={`/creances/${item.id}`}><ChevronRight className="size-4 text-muted-foreground" /></Link>}
      </div>
      {expanded === item.id && <div className="flex items-center justify-between bg-muted/30 px-10 py-4 text-sm"><span className="text-muted-foreground">{t("recovery.unpaidInvoicesCount", { count: item.unpaidInvoiceCount })}</span><Link href={`/creances/${item.id}`} className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700">{t("recovery.openFile")}</Link></div>}
    </div>)}
  </Card>;
}

export function ClientRecoveryPage() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ["client", id], queryFn: () => getClient(id), enabled: Boolean(id) });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const client = query.data;
  const [name, secondary] = resolveNamePair(client);
  const displayName = [name, secondary === "—" ? "" : secondary].filter(Boolean).join(" ");
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href="/clients" className="text-red-600 hover:underline">{t("recovery.clients")}</Link><span className="mx-2">›</span>{displayName}</div>
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div className="flex items-center gap-3"><span className="flex size-12 items-center justify-center rounded-xl bg-red-600 text-lg font-bold text-white">{displayName.charAt(0)}</span><div><h1 className="text-2xl font-bold">{displayName}</h1><p className="mt-1 text-sm text-muted-foreground">{client.wilaya ?? "—"} · {client.registryNumber ?? (client.type === "INDIVIDUAL" ? "Particulier" : "—")} · UUID : {client.id}</p></div></div>
      <div className="flex flex-wrap gap-3"><Metric label={t("recovery.totalDue")} value={formatAmount(client.computedTotal)} accent /><Metric label={t("recovery.accounts")} value={String(client.accounts.length)} /><Metric label={t("recovery.receivables")} value={String(client.creances.length)} /></div>
    </div>
    <Card><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5"><Info label={t("recovery.type")} value={client.type === "ORGANIZATION" ? t("recovery.organization") : t("recovery.individual")} /><Info label={t("recovery.contact")} value={client.contactName ?? "—"} /><Info label={t("recovery.wilaya")} value={client.wilaya ?? "—"} /><Info label={t("recovery.address")} value={client.address ?? "—"} /><Info label={t("recovery.createdOn")} value={formatDate(client.createdAt)} /></div></Card>
    <section><h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><Building2 className="size-5 text-red-600" />{t("recovery.accounts")} <span className="text-sm font-normal text-muted-foreground">{client.accounts.length}</span></h2><Card className="overflow-hidden p-0"><div className="grid grid-cols-[1.4fr_.8fr_1fr_1fr_28px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase text-muted-foreground"><span>Custcode</span><span>{t("recovery.receivables")}</span><span>{t("recovery.totalDue")}</span><span>{t("recovery.status")}</span><span /></div>{client.accounts.map((account) => <Link key={account.id} href={`/accounts/${account.id}`} className="grid grid-cols-[1.4fr_.8fr_1fr_1fr_28px] items-center gap-3 border-b px-4 py-3.5 last:border-0 hover:bg-red-50/50 dark:hover:bg-red-950/10"><span className="font-mono text-sm font-semibold text-red-600">{account.custcode}</span><span>{account.creanceCount}</span><span className="font-mono font-semibold">{formatAmount(account.total)}</span><StatusPill status={account.status} /><ChevronRight className="size-4 text-muted-foreground" /></Link>)}</Card></section>
    <section><h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><FileText className="size-5 text-red-600" />{t("recovery.allReceivables")} <span className="text-sm font-normal text-muted-foreground">{client.creances.length}</span></h2><CreanceRows items={client.creances} /></section>
  </div>;
}

export function AccountRecoveryPage() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ["account", id], queryFn: () => getAccount(id), enabled: Boolean(id) });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const account = query.data;
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href="/clients" className="text-red-600">{t("recovery.clients")}</Link><span className="mx-2">›</span><Link href={`/clients/${account.client.id}`} className="text-red-600">{account.client.displayName}</Link><span className="mx-2">›</span>{account.custcode}</div>
    <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-lg bg-red-600 font-bold text-white">A</span><div><h1 className="text-2xl font-bold">{t("recovery.accountTitle", { custcode: account.custcode })}</h1><div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">{account.client.displayName}<StatusPill status={account.status} /></div></div></div><div className="flex gap-3"><Metric label={t("recovery.totalDue")} value={formatAmount(account.computedTotal)} accent /><Metric label={t("recovery.receivables")} value={String(account.creanceCount)} /></div></div>
    <Card><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"><Info label="Custcode" value={account.custcode} /><Info label={t("recovery.commercialCode")} value={account.commercialCode ?? "—"} /><Info label={t("recovery.activation")} value={formatDate(account.accountActiveDate)} /><Info label={t("recovery.paidInvoices")} value={account.paidInvoiceCount?.toString() ?? "—"} /></div></Card>
    <section><h2 className="mb-3 text-lg font-semibold">{t("recovery.accountReceivables")} <span className="ms-2 text-sm font-normal text-muted-foreground">{account.creances.length}</span></h2><CreanceRows items={account.creances} expandable /></section>
  </div>;
}

const Timeline = ({ steps, nextPercent }: { steps: RelanceProgressStep[]; nextPercent: number | null }) => {
  const { t } = useLocale();
  return (
  <div className="mt-7 overflow-x-auto pb-2"><div className="relative grid min-w-[680px]" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(110px, 1fr))` }}>
    <span className="absolute inset-x-12 top-4 h-0.5 bg-red-200 dark:bg-red-950" />
    {steps.map((step) => <div key={step.stepIndex} className="relative z-10 px-2 text-center"><span className={cn("mx-auto flex size-8 items-center justify-center rounded-full border-2 text-xs font-bold", step.completed ? "border-red-600 bg-red-600 text-white" : "border-red-600 bg-card text-red-600")}>{step.completed && !step.isCurrent ? "✓" : step.stepIndex + 1}</span><div className="mt-2 text-xs font-semibold">{t(ACTION_KEYS[step.actionLabel])}</div><div className="mt-1 text-[10px] text-muted-foreground">J+{step.daysSinceCreation} · {ACTOR_KEYS[step.actor] ? t(ACTOR_KEYS[step.actor]!) : step.actor}</div>{step.isCurrent && nextPercent !== null && <div className="mx-auto mt-2 h-1.5 max-w-20 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-red-600" style={{ width: `${nextPercent}%` }} /></div>}</div>)}
  </div></div>
  );
};

export function CreanceRecoveryPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const { t } = useLocale();
  const query = useQuery({ queryKey: ["creance", id], queryFn: () => getCreance(id), enabled: Boolean(id) });
  const usersQuery = useQuery({ queryKey: ["users", "dossier-agents"], queryFn: () => listUsers({ page: 1, limit: 100 }), enabled: user?.role === UserRole.ADMIN });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const item = query.data;
  const client = item.account?.client;
  const dossier = item.reference ?? "—";
  const agentName = item.assignedUserId ? usersQuery.data?.items.find((entry) => entry.id === item.assignedUserId)?.username ?? assignedLabel(item.assignedUserId, t("recovery.unassignedAgent")) : t("recovery.unassignedAgent");
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href={client ? `/clients/${client.id}` : "/clients"} className="text-red-600">{client?.displayName ?? "Clients"}</Link><span className="mx-2">›</span>{dossier}</div>
    <Card><div className="flex flex-wrap items-start justify-between gap-5"><div><div className="flex items-center gap-3"><h1 className="font-mono text-2xl font-bold">{dossier}</h1><StatusPill status={item.status} /></div><p className="mt-2 text-sm"><Link href={`/clients/${client?.id}`} className="font-medium text-red-600">{client?.displayName ?? "—"}</Link><span className="mx-2 text-muted-foreground">·</span><Link href={`/accounts/${item.account?.id}`} className="font-mono text-muted-foreground">{item.account?.custcode ?? "—"}</Link></p></div><div className="flex flex-wrap justify-end gap-2"><span className="h-fit rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{t("recovery.track", { track: item.resolvedTrackId.replace("TRACK_", "") })}</span><CreanceActions creance={item} /></div></div><div className="mt-5 flex flex-wrap gap-3"><Metric label={t("recovery.amountDue")} value={formatAmount(item.amount)} accent /><Metric label={t("recovery.unpaidInvoices")} value={String(item.unpaidInvoiceCount)} /><Metric label={t("recovery.engagedAmount")} value={formatAmount(item.engagedAmount)} /><Metric label={t("recovery.synced")} value={formatDate(item.lastSyncedAt)} /></div></Card>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]"><div className="space-y-5"><Card><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t("recovery.recoveryProgress")}</h2><span className="text-xs text-muted-foreground">{t("recovery.daysSinceCreation", { count: item.relanceProgress.daysSinceCreation })}</span></div><Timeline steps={item.relanceProgress.steps} nextPercent={item.relanceProgress.nextStep?.progressPercent ?? null} />{item.relanceProgress.nextStep && <div className="mt-5 rounded-lg border border-red-100 bg-red-50/60 p-3 text-sm dark:border-red-950 dark:bg-red-950/20"><span className="font-semibold">{t("recovery.nextStep")}</span> {t(ACTION_KEYS[item.relanceProgress.nextStep.actionLabel])} · {ACTOR_KEYS[item.relanceProgress.nextStep.actor] ? t(ACTOR_KEYS[item.relanceProgress.nextStep.actor]!) : item.relanceProgress.nextStep.actor} · {t("recovery.inDays", { count: item.relanceProgress.nextStep.daysRemaining })}</div>}</Card><Card><InteractionsPanel creanceId={item.id} /></Card><Card><h2 className="mb-4 font-semibold">{t("recovery.documents")}</h2><CreanceDocuments creanceId={item.id} /></Card></div>
      <aside className="space-y-5"><Card><h2 className="font-semibold">{t("recovery.fileInformation")}</h2><div className="mt-4 space-y-3"><Info label={t("recovery.file")} value={dossier} /><Info label={t("recovery.client")} value={client?.displayName ?? "—"} /><Info label={t("recovery.clientUuid")} value={client?.id ?? "—"} /><Info label={t("recovery.account")} value={item.account?.custcode ?? "—"} /><Info label={t("recovery.amount")} value={formatAmount(item.amount)} /><Info label={t("recovery.status")} value={t(`status.${item.status}`)} /><Info label={t("recovery.createdOn")} value={formatDate(item.createdAt)} /><Info label={t("recovery.lastSync")} value={formatDate(item.lastSyncedAt)} /></div></Card><Card><h2 className="font-semibold">{t("recovery.assignment")}</h2><div className="mt-4 flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-full bg-red-600 font-semibold text-white">{agentName === t("recovery.unassignedAgent") ? "?" : agentName.charAt(0).toUpperCase()}</span><div><div className="font-semibold">{agentName}</div><div className="text-xs text-muted-foreground">{t("recovery.recoveryAgent")}</div></div></div></Card></aside></div>
  </div>;
}

export function CreancesRecoveryPage() {
  const { t } = useLocale();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<CreanceStatus | "ALL">("ALL");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [unassigned, setUnassigned] = useState(false);
  const [wilaya, setWilaya] = useState("");
  const [clientType, setClientType] = useState<"" | "INDIVIDUAL" | "ORGANIZATION">("");
  const [minAmount, setMinAmount] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("creances", 20);
  const [exporting, setExporting] = useState<CreanceExportFormat | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [targetUserId, setTargetUserId] = useState("");
  const [assigning, setAssigning] = useState(false);
  const queryParams = {
    page,
    limit: pageSize,
    sortBy: "amount" as const,
    order: "desc" as const,
    status: status === "ALL" ? undefined : status,
    assignedUserId: unassigned ? undefined : assignedUserId || undefined,
    unassigned: unassigned || undefined,
    wilaya: wilaya.trim() || undefined,
    type: clientType || undefined,
    minAmount: minAmount && Number(minAmount) > 0 ? Number(minAmount) : undefined,
  };
  const query = useQuery({ queryKey: ["creances", queryParams], queryFn: () => listCreances(queryParams) });
  const usersQuery = useQuery({ queryKey: ["users", "creance-filter"], queryFn: () => listUsers({ page: 1, limit: 100, sortBy: "username", order: "asc" }), enabled: user?.role === UserRole.ADMIN });
  const rows = useMemo(() => (query.data?.items ?? []).filter((item) => `${item.reference ?? ""} ${item.id} ${item.account?.custcode ?? ""} ${item.account?.client.displayName ?? ""}`.toLowerCase().includes(search.toLowerCase())), [query.data, search]);
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const statuses: Array<CreanceStatus | "ALL"> = ["ALL", ...Object.keys(STATUS_CLASSES) as CreanceStatus[]];
  const activeFilterCount = [search.trim(), status !== "ALL", assignedUserId, unassigned, wilaya.trim(), clientType, minAmount].filter(Boolean).length;
  const clearFilters = () => { setSearch(""); setStatus("ALL"); setAssignedUserId(""); setUnassigned(false); setWilaya(""); setClientType(""); setMinAmount(""); setPage(1); };
  const canBulkAssign = user?.role === UserRole.ADMIN;
  const visibleIds = rows.map((item) => item.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const toggleSelection = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length < 100 ? [...current, id] : current);
  const toggleAllVisible = () => setSelectedIds((current) => allVisibleSelected ? current.filter((id) => !visibleIds.includes(id)) : Array.from(new Set([...current, ...visibleIds])).slice(0, 100));
  const submitBulkAssignment = async () => {
    if (!selectedIds.length || !targetUserId.trim()) return;
    setAssigning(true);
    try {
      const result = await bulkAssignCreances(selectedIds, targetUserId.trim());
      setSelectedIds([]);
      setTargetUserId("");
      setBulkDialogOpen(false);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["creances"] }), queryClient.invalidateQueries({ queryKey: ["clients"] })]);
      toast.success(t("recovery.bulkAssignSuccess", { count: result.assigned }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("recovery.bulkAssignFailed"));
    } finally {
      setAssigning(false);
    }
  };
  const downloadExport = async (format: CreanceExportFormat) => {
    setExporting(format);
    try {
      const { page: _page, limit: _limit, ...filters } = queryParams;
      void _page; void _limit;
      const result = await exportCreances(format, filters);
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(t("recovery.exportSuccess"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("recovery.exportFailed"));
    } finally {
      setExporting(null);
    }
  };
  return <div className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold">{t("recovery.receivables")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("recovery.receivablesSummary", { count: query.data.pagination.total })}</p></div><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" disabled={exporting !== null}><Download className="size-4" />{exporting ? t("recovery.exporting") : t("recovery.export")}</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => void downloadExport("csv")}>{t("recovery.exportCsv")}</DropdownMenuItem><DropdownMenuItem onSelect={() => void downloadExport("xlsx")}>{t("recovery.exportXlsx")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
    <div className="flex flex-wrap items-center gap-3"><label className="relative block w-full max-w-sm"><Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("recovery.searchReceivables")} className="h-10 w-full rounded-lg border bg-background ps-9 pe-3 text-sm outline-none focus:border-red-500" /></label>
      <select aria-label={t("recovery.filterStatus")} value={status} onChange={(event) => { setStatus(event.target.value as CreanceStatus | "ALL"); setPage(1); }} className="h-10 rounded-lg border bg-card px-3 text-sm"><option value="ALL">{t("common.allStatuses")}</option>{(Object.keys(STATUS_CLASSES) as CreanceStatus[]).map((value) => <option key={value} value={value}>{t(`status.${value}`)}</option>)}</select>
      {user?.role === UserRole.ADMIN && <select aria-label={t("recovery.filterAgent")} value={assignedUserId} disabled={unassigned} onChange={(event) => { setAssignedUserId(event.target.value); setPage(1); }} className="h-10 rounded-lg border bg-card px-3 text-sm disabled:opacity-50"><option value="">{t("common.allAgents")}</option>{usersQuery.data?.items.filter((entry) => entry.isActive).map((entry) => <option key={entry.id} value={entry.id}>{entry.username}</option>)}</select>}
      <button onClick={() => { setUnassigned((value) => !value); setAssignedUserId(""); setPage(1); }} className={cn("h-10 rounded-lg border px-4 text-sm", unassigned ? "border-red-600 bg-red-600 text-white" : "bg-card text-muted-foreground")}><UserRound className="me-2 inline size-4" />{t("common.unassigned")}</button>
      <input value={wilaya} onChange={(event) => { setWilaya(event.target.value); setPage(1); }} aria-label={t("recovery.filterWilaya")} placeholder={t("recovery.wilaya")} className="h-10 w-40 rounded-lg border bg-background px-3 text-sm outline-none focus:border-red-500" />
      <select aria-label={t("recovery.filterType")} value={clientType} onChange={(event) => { setClientType(event.target.value as typeof clientType); setPage(1); }} className="h-10 rounded-lg border bg-card px-3 text-sm"><option value="">{t("recovery.allTypes")}</option><option value="ORGANIZATION">{t("recovery.organization")}</option><option value="INDIVIDUAL">{t("recovery.individual")}</option></select>
      <input type="number" min="0" step="1000" value={minAmount} onChange={(event) => { setMinAmount(event.target.value); setPage(1); }} aria-label={t("recovery.minimumAmount")} placeholder={t("recovery.minimumAmount")} className="h-10 w-44 rounded-lg border bg-background px-3 text-sm outline-none focus:border-red-500" />
      <Button type="button" variant="outline" onClick={clearFilters} disabled={activeFilterCount === 0}>{t("recovery.clearFilters")}{activeFilterCount > 0 && <span className="ms-2 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] text-white">{activeFilterCount}</span>}</Button>
    </div>
    <div className="flex flex-wrap gap-2">{statuses.map((value) => <button key={value} onClick={() => { setStatus(value); setPage(1); }} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", status === value ? "border-red-600 bg-red-600 text-white" : "bg-card hover:border-red-300")}>{value === "ALL" ? t("common.allStatuses") : t(`status.${value}`)}</button>)}</div>
    {canBulkAssign && selectedIds.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 dark:border-red-950 dark:bg-red-950/20"><span className="text-sm font-semibold">{t("recovery.selectedCount", { count: selectedIds.length })}</span><div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>{t("recovery.clearSelection")}</Button><Button size="sm" onClick={() => setBulkDialogOpen(true)}><UserRound className="size-4" />{t("recovery.assignSelected")}</Button></div></div>}
    <Dialog open={bulkDialogOpen} onOpenChange={setBulkDialogOpen}><DialogContent><DialogHeader><DialogTitle>{t("recovery.bulkAssignTitle")}</DialogTitle><DialogDescription>{t("recovery.bulkAssignDescription", { count: selectedIds.length })}</DialogDescription></DialogHeader><div><div className="mb-2 text-sm font-semibold">{t("recovery.activeUsers")}</div>{usersQuery.isLoading && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("common.loading")}</div>}{usersQuery.isError && <div className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{t("recovery.usersLoadFailed")}</div>}<div className="max-h-72 space-y-2 overflow-y-auto pe-1">{usersQuery.data?.items.filter((entry) => entry.isActive).map((entry) => <button type="button" key={entry.id} onClick={() => setTargetUserId(entry.id)} className={cn("flex w-full items-center gap-3 rounded-lg border p-3 text-start transition", targetUserId === entry.id ? "border-red-600 bg-red-50 ring-2 ring-red-600/15 dark:bg-red-950/30" : "hover:border-red-300 hover:bg-muted/50")}><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-600 font-semibold text-white">{entry.username.charAt(0).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{entry.username}</span><span className="block text-xs text-muted-foreground">{t(`roles.${entry.role}`)}</span></span><span className={cn("size-4 rounded-full border-2", targetUserId === entry.id ? "border-red-600 bg-red-600 ring-2 ring-white" : "border-muted-foreground/40")} /></button>)}</div>{usersQuery.data && usersQuery.data.items.filter((entry) => entry.isActive).length === 0 && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("recovery.noActiveUsers")}</div>}</div><DialogFooter><Button variant="outline" onClick={() => setBulkDialogOpen(false)}>{t("common.cancel")}</Button><Button onClick={() => void submitBulkAssignment()} disabled={!targetUserId || assigning}>{assigning ? t("recovery.assigning") : t("common.confirm")}</Button></DialogFooter></DialogContent></Dialog>
    <div className="text-end text-sm text-muted-foreground">{t("common.results", { count: rows.length })}</div>
    <Card className="overflow-hidden p-0">
      <div className="grid grid-cols-[32px_1.4fr_1fr_1fr_1fr_1fr_1fr_24px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase text-muted-foreground">
        <span>{canBulkAssign && <input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} aria-label={t("recovery.selectAllPage")} className="size-4 accent-red-600" />}</span>
        <span>{t("recovery.client")}</span><span>{t("recovery.file")}</span><span>{t("recovery.account")}</span><span>{t("recovery.amount")}</span><span>{t("recovery.status")}</span><span>{t("recovery.journey")}</span><span />
      </div>
      {rows.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">{t("recovery.noFilterMatch")}</div>}
      {rows.map((item: CreanceFull) => <div key={item.id} className="grid grid-cols-[32px_1.4fr_1fr_1fr_1fr_1fr_1fr_24px] items-center gap-3 border-b px-4 py-3.5 text-sm last:border-0 hover:bg-red-50/50 dark:hover:bg-red-950/10">
        <span>{canBulkAssign && <input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => toggleSelection(item.id)} aria-label={t("recovery.selectReceivable", { reference: item.reference ?? "—" })} className="size-4 accent-red-600" />}</span>
        <Link href={`/creances/${item.id}`} className="contents"><span className="truncate font-medium">{item.account?.client.displayName ?? "—"}</span><span className="font-mono font-semibold">{item.reference ?? "—"}</span><span className="font-mono text-red-600">{item.account?.custcode ?? "—"}</span><span className="font-mono font-semibold">{formatAmount(item.amount)}</span><StatusPill status={item.status} /><span className="text-xs font-semibold text-muted-foreground">{t("recovery.track", { track: item.resolvedTrackId.replace("TRACK_", "") })}</span><ChevronRight className="size-4 text-muted-foreground" /></Link>
      </div>)}
    </Card>
    <PaginationControls page={page} pageSize={pageSize} totalPages={query.data.pagination.totalPages} hasPrevious={query.data.pagination.hasPrevious} hasNext={query.data.pagination.hasNext} onPageChange={setPage} onPageSizeChange={(value) => { setPageSize(value); setPage(1); }} />
  </div>;
}
