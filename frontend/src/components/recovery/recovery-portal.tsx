"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronDown, ChevronRight, DollarSign, Download, FileText, Filter, Flag, ListChecks, MapPin, Search, TriangleAlert, UserRound } from "lucide-react";
import { getAccount, updateAccountStatus } from "@/lib/api/accounts";
import { getClient } from "@/lib/api/clients";
import { listInteractions } from "@/lib/api/interactions";
import { bulkAssignCreances, exportCreances, getCreance, getCreanceAssignmentSummary, listCreances, type CreanceAssignmentSummary, type CreanceExportFormat } from "@/lib/api/creances";
import { listAllUsers } from "@/lib/api/users";
import { CreanceDocuments } from "@/components/creance/creance-documents";
import { AccountPayments } from "@/components/payment/account-payments";
import { CreanceActions, InteractionsPanel } from "@/components/recovery/creance-workflow";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { resolveNamePair } from "@/lib/client-name";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { can } from "@/lib/auth/permissions";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import type { AccountCreanceItem, AccountDetail, AccountStatus } from "@/types/account";
import type { ClientAccountSummary, ClientCreanceItem } from "@/types/client";
import type { CreanceFull, CreanceStatus, RelanceActionLabel, RelanceActor, RelanceProgressStep } from "@/types/creance";
import { UserRole } from "@/types/user";
import type { MessageKey } from "@/lib/i18n/t";
import { ApiError } from "@/types/api";
import { useTablePageSize } from "@/hooks/use-table-page-size";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";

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
  WRITTEN_OFF: "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100",
};

const pillTrigger = "h-9 w-auto! rounded-full border bg-background px-3.5 shadow-none";
const CREANCES_SCROLL_KEY = "recovo:creances-scroll-position";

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

const AccountStatusPill = ({ status }: { status: AccountStatus }) => {
  const { t } = useLocale();
  return (
    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
      <span className="size-1.5 rounded-full bg-current" />
      {t(`accountStatus.${status}`)}
    </span>
  );
};

const Metric = ({ label, value, accent, hint }: { label: string; value: string; accent?: boolean; hint?: string }) => {
  const labelClass = cn(
    "text-[10px] font-semibold uppercase",
    accent ? "text-white/75" : "text-muted-foreground",
    hint && "cursor-help underline decoration-dotted underline-offset-2",
  );
  return (
    <div className={cn("min-w-24 rounded-xl border bg-card px-4 py-3 text-center", accent && "border-red-600 bg-red-600 text-white")}>
      {hint ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <div className={labelClass}>{label}</div>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            <p className="text-xs">{hint}</p>
          </TooltipContent>
        </Tooltip>
      ) : (
        <div className={labelClass}>{label}</div>
      )}
      <div className="mt-1 font-mono text-lg font-bold">{value}</div>
    </div>
  );
};

const Info = ({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) => (
  <div>
    {hint ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="cursor-help text-[10px] font-semibold uppercase tracking-wide text-muted-foreground underline decoration-dotted underline-offset-2">
            {label}
          </div>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="text-xs">{hint}</p>
        </TooltipContent>
      </Tooltip>
    ) : (
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
    )}
    <div className="mt-1 text-sm font-medium">{value || "—"}</div>
  </div>
);

const Loading = () => <div className="space-y-3">{[1, 2, 3, 4].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-muted" />)}</div>;
const ErrorState = ({ message }: { message?: string }) => { const { t } = useLocale(); return <Card className="border-destructive/30 text-sm text-destructive">{message ?? t("recovery.loadError")}</Card>; };
const resolvedAssignedName = (assignedUserId: string | null, summary: CreanceAssignmentSummary[] | undefined, unassignedLabel: string, fallbackLabel: string) =>
  assignedUserId ? summary?.find((entry) => entry.userId === assignedUserId)?.username ?? fallbackLabel : unassignedLabel;
const TERMINAL_CREANCE_STATUSES: CreanceStatus[] = ["PAID", "UNRECOVERED", "WRITTEN_OFF"];
const isTerminalCreance = (status: CreanceStatus) => TERMINAL_CREANCE_STATUSES.includes(status);

const PaginationControls = ({ page, pageSize, totalPages, hasPrevious, hasNext, onPageChange, onPageSizeChange }: { page: number; pageSize: number; totalPages: number; hasPrevious: boolean; hasNext: boolean; onPageChange: (page: number) => void; onPageSizeChange: (size: number) => void }) => {
  const { t } = useLocale();
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
    <div className="flex items-center gap-2 text-sm text-muted-foreground"><span>{t("common.pageSize")}</span><Select value={String(pageSize)} onValueChange={(value) => onPageSizeChange(Number(value))}><SelectTrigger aria-label={t("common.pageSize")} className="h-8 w-24 rounded-full border bg-background px-3 font-semibold text-foreground shadow-none"><SelectValue /></SelectTrigger><SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0"><SelectItem value="10">10</SelectItem><SelectItem value="20">20</SelectItem><SelectItem value="50">50</SelectItem><SelectItem value="100">100</SelectItem></SelectContent></Select></div>
    <div className="flex items-center gap-3"><Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={!hasPrevious}>{t("clients.previous")}</Button><span className="text-sm text-muted-foreground">{t("clients.page", { page, totalPages: Math.max(totalPages, 1) })}</span><Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={!hasNext}>{t("clients.next")}</Button></div>
  </div>;
};

type NestedCreance = ClientCreanceItem | AccountCreanceItem;

const interactionLabelKey = (type: "SMS" | "CALL" | "EMAIL" | "VISIT" | "COURIER" | "MISE_EN_DEMEURE") => ({ CALL: "call", EMAIL: "email", SMS: "sms", VISIT: "visit", COURIER: "courier", MISE_EN_DEMEURE: "miseEnDemeure" } as const)[type];

function NestedCreanceDetails({ item }: { item: NestedCreance }) {
  const { t } = useLocale();
  const interactionsQuery = useQuery({ queryKey: ["interactions", item.id], queryFn: () => listInteractions(item.id) });
  const interactions = interactionsQuery.data?.items.slice(0, 3) ?? [];
  return <div className="border-t bg-muted/20 px-5 py-5 animate-in fade-in slide-in-from-top-1 duration-200 sm:px-7">
    <div className="grid gap-6 lg:grid-cols-2 lg:divide-x rtl:lg:divide-x-reverse">
      <div className="lg:pe-7">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("workflow.interactionHistory")}</h4>
        {interactionsQuery.isLoading && <p className="mt-4 text-sm text-muted-foreground">{t("common.loading")}</p>}
        {interactionsQuery.isError && <p className="mt-4 text-sm text-destructive">{t("workflow.interactionsLoadFailed")}</p>}
        {!interactionsQuery.isLoading && !interactionsQuery.isError && interactions.length === 0 && <p className="mt-4 text-sm italic text-muted-foreground">{t("workflow.noInteractions")}</p>}
        <div className="mt-2 divide-y">{interactions.map((interaction) => <div key={interaction.id} className="py-3 first:pt-2"><div className="flex items-center justify-between gap-3"><strong className="text-sm">{t(`workflow.${interactionLabelKey(interaction.type)}`)}</strong><span className="text-xs text-muted-foreground">{formatDate(interaction.createdAt)}</span></div><p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{interaction.notes}</p></div>)}</div>
      </div>
      <div className="space-y-3 lg:ps-7">
        <div className="flex items-center justify-between gap-4 text-sm">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-help text-muted-foreground underline decoration-dotted underline-offset-2">{t("recovery.originalTotal")}</span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p className="text-xs">{t("recovery.originalTotalHint")}</p>
            </TooltipContent>
          </Tooltip>
          <strong className="font-mono">{formatAmount(item.originalTotal)}</strong>
        </div>
        <div className="flex items-center justify-between gap-4 text-sm">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-help text-muted-foreground underline decoration-dotted underline-offset-2">{isTerminalCreance(item.status) ? t("recovery.billingInferredPaid") : t("recovery.confirmedPayments")}</span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p className="text-xs">{isTerminalCreance(item.status) ? t("recovery.paidAmountTerminalHint") : t("recovery.paidAmountActiveHint")}</p>
            </TooltipContent>
          </Tooltip>
          <strong className="font-mono text-emerald-600">{formatAmount(item.paidAmount)}</strong>
        </div>
        <div className="flex items-center justify-between gap-4 text-sm">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-help text-muted-foreground underline decoration-dotted underline-offset-2">{t("recovery.remainingAmount")}</span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p className="text-xs">{isTerminalCreance(item.status) ? t("recovery.remainingAmountTerminalHint") : t("recovery.remainingAmountActiveHint")}</p>
            </TooltipContent>
          </Tooltip>
          <strong className="font-mono">{formatAmount(item.remainingAmount)}</strong>
        </div>
        <div className="flex items-center justify-between gap-4 text-sm"><span className="text-muted-foreground">{t("recovery.unpaidInvoices")}</span><strong>{item.unpaidInvoiceCount}</strong></div>
        <div className="flex justify-end border-t pt-3"><Link href={`/creances/${item.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-red-600 hover:text-red-700">{t("recovery.openFile")}<ChevronRight className="size-4" /></Link></div>
      </div>
    </div>
  </div>;
}

function CreanceRows({ items, expandable = false, embedded = false }: { items: NestedCreance[]; expandable?: boolean; embedded?: boolean }) {
  const { t } = useLocale();
  const assignmentSummaryQuery = useQuery({ queryKey: ["creances", "assignment-summary"], queryFn: getCreanceAssignmentSummary });
  const [expanded, setExpanded] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => {
    if (!expanded) return;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => rowRefs.current[expanded]?.scrollIntoView({ behavior: "smooth", block: "start" })));
    return () => cancelAnimationFrame(frame);
  }, [expanded]);
  const rows = <>
    <div className="grid grid-cols-[1fr_1fr_1fr_1fr_24px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      <span>{t("recovery.amount")}</span><span>{t("recovery.status")}</span><span>{t("recovery.assigned")}</span><span>{t("recovery.synced")}</span><span />
    </div>
    {items.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">{t("recovery.noReceivables")}</div>}
    {items.map((item) => <div key={item.id} ref={(node) => { rowRefs.current[item.id] = node; }} className="scroll-mt-28 border-b last:border-0">
      <div role={expandable ? "button" : undefined} tabIndex={expandable ? 0 : undefined} aria-expanded={expandable ? expanded === item.id : undefined} onClick={expandable ? () => setExpanded(expanded === item.id ? null : item.id) : undefined} onKeyDown={expandable ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpanded(expanded === item.id ? null : item.id); } } : undefined} className={cn("group grid grid-cols-[1fr_1fr_1fr_1fr_24px] items-center gap-3 px-4 py-3.5 transition-colors hover:bg-red-50/50 dark:hover:bg-red-950/10", expandable && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500", expanded === item.id && "bg-red-50/65 dark:bg-red-950/20")}>
        <Link href={`/creances/${item.id}`} onClick={(event) => event.stopPropagation()} className={cn("w-fit font-mono text-sm font-semibold hover:text-red-600 hover:underline", expanded === item.id && "text-red-600")}>{formatAmount(item.amount)}</Link>
        <StatusPill status={item.status} />
        <span className="truncate text-sm">{resolvedAssignedName(item.assignedUserId, assignmentSummaryQuery.data, t("recovery.unassignedAgent"), t("common.agent"))}</span>
        <span className="text-sm text-muted-foreground">{formatDate(item.lastSyncedAt)}</span>
        {expandable ? <span className="flex size-7 items-center justify-center rounded-full transition-colors group-hover:bg-background" aria-label={t("recovery.showDetails")}><ChevronDown className={cn("size-4 transition-transform duration-200", expanded === item.id && "rotate-180 text-red-600")} /></span> : <Link href={`/creances/${item.id}`}><ChevronRight className="size-4 text-muted-foreground" /></Link>}
      </div>
      {expanded === item.id && <NestedCreanceDetails item={item} />}
    </div>)}
  </>;
  return embedded ? <div className="overflow-hidden">{rows}</div> : <Card className="overflow-hidden p-0">{rows}</Card>;
}

function ClientAccountRow({ account, expanded, hasActiveAccount, onToggle }: { account: ClientAccountSummary; expanded: boolean; hasActiveAccount: boolean; onToggle: () => void }) {
  const { t } = useLocale();
  const accountRef = useRef<HTMLDivElement>(null);
  const detailsQuery = useQuery({
    queryKey: ["account", account.id],
    queryFn: () => getAccount(account.id),
    enabled: expanded,
  });

  useEffect(() => {
    if (!expanded || !detailsQuery.data) return;
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => accountRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    });
    return () => cancelAnimationFrame(frame);
  }, [detailsQuery.data, expanded]);

  return <div ref={accountRef} className={cn("scroll-mt-28 border-b border-s-4 border-s-transparent transition-all last:border-b-0", expanded && "border-y border-y-red-200 border-s-red-600 bg-red-50/25 dark:border-y-red-900 dark:bg-red-950/10", hasActiveAccount && !expanded && "opacity-60 hover:opacity-100")}>
    <button type="button" aria-expanded={expanded} onClick={onToggle} className={cn("grid w-full grid-cols-[1.4fr_.7fr_1fr_1fr_28px] items-center gap-4 px-5 py-4 text-start transition-colors hover:bg-red-50/40 dark:hover:bg-red-950/10", expanded && "bg-red-50/75 dark:bg-red-950/25")}>
      <strong className="font-mono text-sm text-red-600">{account.custcode}</strong>
      <span className="text-sm">{account.creanceCount}</span>
      <strong className="font-mono text-sm">{formatAmount(account.total)}</strong>
      <StatusPill status={account.status} />
      <ChevronDown className={cn("size-4 text-muted-foreground transition-transform duration-200", expanded && "rotate-180 text-red-600")} />
    </button>
    {expanded && <div className="space-y-5 border-t bg-muted/15 px-5 py-5 animate-in fade-in slide-in-from-top-1 duration-200 sm:px-7">
      {detailsQuery.isLoading && <div className="h-24 animate-pulse rounded-xl bg-muted" />}
      {detailsQuery.isError && <ErrorState message={detailsQuery.error instanceof Error ? detailsQuery.error.message : undefined} />}
      {detailsQuery.data && <>
        <div className="flex items-center gap-2 border-b border-red-100 pb-3 text-sm dark:border-red-950"><span className="size-2 rounded-full bg-red-600" /><span className="font-medium text-muted-foreground">Custcode</span><strong className="font-mono text-red-600">{detailsQuery.data.custcode}</strong></div>
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3 xl:[&>div:not(:first-child)]:border-s xl:[&>div:not(:first-child)]:ps-6">
          <Info label={t("recovery.commercialCode")} value={detailsQuery.data.commercialCode ?? "—"} />
          <Info label={t("recovery.activation")} value={formatDate(detailsQuery.data.accountActiveDate)} />
          <Info label={t("recovery.paidInvoices")} value={detailsQuery.data.paidInvoiceCount?.toString() ?? "—"} />
        </div>
        <div className="overflow-hidden border-t pt-4">
          <h3 className="pb-3 font-semibold">{t("recovery.accountReceivables")} <span className="ms-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300">{detailsQuery.data.creances.length}</span></h3>
          <CreanceRows items={detailsQuery.data.creances} expandable embedded />
        </div>
      </>}
    </div>}
  </div>;
}

export function ClientRecoveryPage() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const [expandedAccountId, setExpandedAccountId] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["client", id], queryFn: () => getClient(id), enabled: Boolean(id) });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const client = query.data;
  const [name, secondary] = resolveNamePair(client);
  const displayName = [name, secondary === "—" ? "" : secondary].filter(Boolean).join(" ");
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href="/clients" className="text-red-600 hover:underline">{t("recovery.clients")}</Link><span className="mx-2">›</span>{displayName}</div>
    <div className="sticky -top-4 z-20 -mx-4 flex flex-wrap items-start justify-between gap-5 border-b bg-page-background px-4 py-1 before:absolute before:-top-4 before:inset-x-0 before:h-4 before:bg-page-background before:content-[''] sm:-mx-6 sm:px-6">
      <div className="flex items-center gap-3"><span className="flex size-12 items-center justify-center rounded-xl bg-red-600 text-lg font-bold text-white">{displayName.charAt(0)}</span><div><h1 className="text-2xl font-bold">{displayName}</h1><p className="mt-1 text-sm text-muted-foreground">{client.type === "ORGANIZATION" ? t("recovery.organization") : t("recovery.individual")} · {client.wilaya ?? "—"} · {client.registryNumber ?? "—"}</p></div></div>
      <div className="flex flex-wrap gap-3"><Metric label={t("recovery.totalDue")} value={formatAmount(client.computedTotal)} accent hint={t("recovery.totalDueHint")} /><Metric label={t("recovery.accounts")} value={String(client.accounts.length)} /><Metric label={t("recovery.receivables")} value={String(client.creances.length)} /></div>
    </div>
    <Card><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5"><Info label={t("recovery.type")} value={client.type === "ORGANIZATION" ? t("recovery.organization") : t("recovery.individual")} /><Info label={t("recovery.contact")} value={client.contactName ?? "—"} /><Info label={t("recovery.wilaya")} value={client.wilaya ?? "—"} /><Info label={t("recovery.address")} value={client.address ?? "—"} /><Info label={t("recovery.createdOn")} value={formatDate(client.createdAt)} /></div></Card>
    <section><Card className="overflow-hidden p-0"><div className="flex items-center gap-2 border-b px-5 py-4 font-semibold"><Building2 className="size-5 text-red-600" />{t("recovery.accounts")} <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{client.accounts.length}</span></div><div className="grid grid-cols-[1.4fr_.7fr_1fr_1fr_28px] gap-4 border-b bg-muted/45 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><span>Custcode</span><span>{t("recovery.receivables")}</span><span>{t("recovery.totalDue")}</span><span>{t("recovery.status")}</span><span /></div>{client.accounts.map((account) => <ClientAccountRow key={account.id} account={account} expanded={expandedAccountId === account.id} hasActiveAccount={expandedAccountId !== null} onToggle={() => setExpandedAccountId((current) => current === account.id ? null : account.id)} />)}</Card></section>
  </div>;
}

export function AccountRecoveryPage() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["account", id], queryFn: () => getAccount(id), enabled: Boolean(id) });
  const mutation = useMutation({
    mutationFn: () => updateAccountStatus(id, "ACTIVE_WITH_DEBTS"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["account", id] });
      queryClient.invalidateQueries({ queryKey: ["accounts", id] });
      toast.success(t("recovery.accountStatusUpdated"));
    },
  });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const account = query.data;
  const canUpdateStatus = can(user?.role, "UPDATE_ACCOUNT_STATUS") && (
    user?.role === UserRole.ADMIN || account.creances.some((creance) => creance.assignedUserId === user?.id)
  );
  const statusError = mutation.error instanceof ApiError
    ? mutation.error.status === 400
      ? t("recovery.accountStatusInvalid")
      : mutation.error.status === 403
        ? t("recovery.accountStatusForbidden")
        : mutation.error.status === 404
          ? t("recovery.accountStatusNotFound")
          : mutation.error.message
    : mutation.error
      ? t("recovery.accountStatusUpdateFailed")
      : null;
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href="/clients" className="text-red-600">{t("recovery.clients")}</Link><span className="mx-2">›</span><Link href={`/clients/${account.client.id}`} className="text-red-600">{account.client.displayName}</Link><span className="mx-2">›</span>{account.custcode}</div>
    <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-lg bg-red-600 font-bold text-white">A</span><div><h1 className="text-2xl font-bold">{t("recovery.accountTitle", { custcode: account.custcode })}</h1><div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><AccountStatusPill status={account.status} />{account.creanceRollupStatus && <StatusPill status={account.creanceRollupStatus} />}</div></div></div><div className="flex flex-wrap gap-3"><Metric label={t("recovery.totalDue")} value={formatAmount(account.computedTotal)} accent hint={t("recovery.totalDueHint")} /><Metric label={t("recovery.receivables")} value={String(account.creanceCount)} /><Tooltip><TooltipTrigger asChild><div><Metric label={t("recovery.confirmedPayments")} value={formatAmount(account.confirmedPaymentTotal)} /></div></TooltipTrigger><TooltipContent><p className="max-w-xs text-xs">{t("recovery.confirmedPaymentsHint")}</p></TooltipContent></Tooltip></div></div>
    {canUpdateStatus && account.status !== "ACTIVE_WITH_DEBTS" && <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>{t("recovery.setActiveWithDebts")}</Button>}
    {statusError && <p className="text-sm text-destructive">{statusError}</p>}
    <Card><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5"><Info label="Custcode" value={account.custcode} /><Info label={t("recovery.commercialCode")} value={account.commercialCode ?? "—"} /><Info label={t("recovery.accountGroup")} value={account.csGroup ?? "—"} /><Info label={t("recovery.activation")} value={formatDate(account.accountActiveDate)} /><Info label={t("recovery.paidInvoices")} value={account.paidInvoiceCount?.toString() ?? "—"} /></div></Card>
    <section><h2 className="mb-3 text-lg font-semibold">{t("recovery.accountReceivables")} <span className="ms-2 text-sm font-normal text-muted-foreground">{account.creances.length}</span></h2><CreanceRows items={account.creances} expandable /></section>
    <section className="space-y-3"><h2 className="text-lg font-semibold">{t("recovery.paymentHistory")}</h2><AccountPayments accountId={account.id} /></section>
    <BillingReferences account={account} />
  </div>;
}

function BillingReferences({ account }: { account: AccountDetail }) {
  const { t } = useLocale();
  return <Card className="p-0"><details className="group"><summary className="flex cursor-pointer list-none items-center justify-between p-5 [&::-webkit-details-marker]:hidden"><h2 className="font-semibold">{t("recovery.billingReferences")}</h2><ChevronDown className="size-5 text-muted-foreground transition-transform group-open:rotate-180" /></summary><div className="border-t p-5"><p className="mb-4 text-sm text-muted-foreground">{t("recovery.billingReferencesHint")}</p><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"><Info label={t("recovery.totalInvoices")} value={formatAmount(account.totalFactureRaw)} /><Info label={t("recovery.directPaymentInvoices")} value={formatAmount(account.totalFactureDp)} /><Info label={t("recovery.collectionInvoices")} value={formatAmount(account.totalFactureCo)} /><Info label={t("recovery.totalGuarantees")} value={formatAmount(account.totalGcRaw)} /></div></div></details></Card>;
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
  const assignmentSummaryQuery = useQuery({ queryKey: ["creances", "assignment-summary"], queryFn: getCreanceAssignmentSummary });
  const accountId = query.data?.account.id;
  const clientId = query.data?.account.client.id;
  const accountDetailsQuery = useQuery({ queryKey: ["account", accountId], queryFn: () => getAccount(accountId!), enabled: Boolean(accountId) });
  const clientDetailsQuery = useQuery({ queryKey: ["client", clientId], queryFn: () => getClient(clientId!), enabled: Boolean(clientId) });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const item = query.data;
  const client = item.account.client;
  const clientDetails = clientDetailsQuery.data;
  const accountDetails = accountDetailsQuery.data;
  const dossier = t("recovery.receivable");
  const agentName = resolvedAssignedName(item.assignedUserId, assignmentSummaryQuery.data, t("recovery.unassignedAgent"), t("common.agent"));
  const canWriteAssignedWork = user?.role === UserRole.ADMIN || item.assignedUserId === user?.id;
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href={client ? `/clients/${client.id}` : "/clients"} className="text-red-600">{client?.displayName ?? "Clients"}</Link><span className="mx-2">›</span>{dossier}</div>
    <Card><div className="flex flex-wrap items-start justify-between gap-5"><div><h1 className="text-2xl font-bold">{client?.displayName ?? "—"}</h1><p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Link href={`/accounts/${item.account.id}`} className="font-mono text-red-600">{item.account.custcode ?? "—"}</Link><span>·</span><StatusPill status={item.status} /><span>·</span><span className="inline-flex items-center gap-1.5"><UserRound className="size-3.5" />{t("recovery.assigned")}: <span className="font-medium text-foreground">{agentName}</span></span></p></div><div className="flex flex-wrap justify-end gap-2"><span className="h-fit rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{t("recovery.track", { track: item.relanceTrackId.replace("TRACK_", "") })}</span><CreanceActions creance={item} /></div></div><div className="mt-5 flex flex-wrap gap-3"><Metric label={t("recovery.originalTotal")} value={formatAmount(item.originalTotal)} hint={t("recovery.originalTotalHint")} /><Metric label={isTerminalCreance(item.status) ? t("recovery.billingInferredPaid") : t("recovery.confirmedPayments")} value={formatAmount(item.paidAmount)} hint={isTerminalCreance(item.status) ? t("recovery.paidAmountTerminalHint") : t("recovery.paidAmountActiveHint")} /><Metric label={t("recovery.remainingAmount")} value={formatAmount(item.remainingAmount)} accent hint={isTerminalCreance(item.status) ? t("recovery.remainingAmountTerminalHint") : t("recovery.remainingAmountActiveHint")} /><Metric label={t("recovery.unpaidInvoices")} value={String(item.unpaidInvoiceCount)} /><Metric label={t("recovery.synced")} value={formatDate(item.lastSyncedAt)} /></div></Card>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]"><div className="space-y-5"><Card><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t("recovery.recoveryProgress")}</h2><span className="text-xs text-muted-foreground">{t("recovery.daysSinceCreation", { count: item.relanceProgress.daysSinceCreation })}</span></div><Timeline steps={item.relanceProgress.steps} nextPercent={item.relanceProgress.nextStep?.progressPercent ?? null} />{item.relanceProgress.nextStep && <div className="mt-5 rounded-lg border border-red-100 bg-red-50/60 p-3 text-sm dark:border-red-950 dark:bg-red-950/20"><span className="font-semibold">{t("recovery.nextStep")}</span> {t(ACTION_KEYS[item.relanceProgress.nextStep.actionLabel])} · {ACTOR_KEYS[item.relanceProgress.nextStep.actor] ? t(ACTOR_KEYS[item.relanceProgress.nextStep.actor]!) : item.relanceProgress.nextStep.actor} · {t("recovery.inDays", { count: item.relanceProgress.nextStep.daysRemaining })}</div>}</Card><Card><InteractionsPanel creanceId={item.id} canAdd={canWriteAssignedWork} /></Card><Card><h2 className="mb-4 font-semibold">{t("recovery.documents")}</h2><CreanceDocuments creanceId={item.id} canUpload={canWriteAssignedWork} /></Card></div>
      <aside className="space-y-5"><Card><h2 className="font-semibold">{t("recovery.fileInformation")}</h2><div className="mt-4 space-y-3"><Info label={t("recovery.createdOn")} value={formatDate(item.createdAt)} /></div></Card><Card><h2 className="font-semibold">{t("recovery.clientInformation")}</h2>{clientDetailsQuery.isLoading ? <p className="mt-4 text-sm text-muted-foreground">{t("common.loading")}</p> : clientDetailsQuery.isError ? <p className="mt-4 text-sm text-destructive">{t("recovery.loadError")}</p> : <div className="mt-4 space-y-3"><Info label={t("recovery.type")} value={clientDetails?.type === "ORGANIZATION" ? t("recovery.organization") : clientDetails?.type === "INDIVIDUAL" ? t("recovery.individual") : "—"} /><Info label={t("recovery.registryNumber")} value={clientDetails?.registryNumber ?? "—"} /><Info label={t("recovery.contact")} value={clientDetails?.contactName ?? "—"} /><Info label={t("recovery.wilaya")} value={clientDetails?.wilaya ?? "—"} /><Info label={t("recovery.address")} value={clientDetails?.address ?? "—"} /></div>}</Card><Card><h2 className="font-semibold">{t("recovery.accountInformation")}</h2>{accountDetailsQuery.isLoading ? <p className="mt-4 text-sm text-muted-foreground">{t("common.loading")}</p> : accountDetailsQuery.isError ? <p className="mt-4 text-sm text-destructive">{t("recovery.loadError")}</p> : <div className="mt-4 space-y-3"><Info label={t("recovery.commercialCode")} value={accountDetails?.commercialCode ?? "—"} /><Info label={t("recovery.accountGroup")} value={accountDetails?.csGroup ?? "—"} /><Info label={t("recovery.activation")} value={formatDate(accountDetails?.accountActiveDate)} /><Info label={t("recovery.paidInvoices")} value={accountDetails?.paidInvoiceCount?.toString() ?? "—"} />{accountDetails && <BillingReferences account={accountDetails} />}</div>}</Card><Card><h2 className="font-semibold">{t("recovery.assignment")}</h2><div className="mt-4 flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-full bg-red-600 font-semibold text-white">{agentName === t("recovery.unassignedAgent") ? "?" : agentName.charAt(0).toUpperCase()}</span><div><div className="font-semibold">{agentName}</div><div className="text-xs text-muted-foreground">{t("recovery.recoveryAgent")}</div></div></div></Card></aside></div>
  </div>;
}

export function CreancesRecoveryPage() {
  const { t } = useLocale();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const pageRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<CreanceStatus | "ALL">("ALL");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [unassigned, setUnassigned] = useState(false);
  const [wilaya, setWilaya] = useState("");
  const [clientType, setClientType] = useState<"" | "INDIVIDUAL" | "ORGANIZATION">("");
  const [minAmount, setMinAmount] = useState("");
  const [atFinalStep, setAtFinalStep] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("creances", 100);
  const [exporting, setExporting] = useState<CreanceExportFormat | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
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
    minAmount: minAmount ? Number(minAmount) as 100000 | 200000 | 500000 | 1000000 : undefined,
    atFinalStep: atFinalStep || undefined,
    search: search.trim() || undefined,
  };
  const query = useQuery({ queryKey: ["creances", queryParams], queryFn: () => listCreances(queryParams) });
  const usersQuery = useQuery({ queryKey: ["users", "creance-filter"], queryFn: listAllUsers, enabled: user?.role === UserRole.ADMIN });
  const assignmentSummaryQuery = useQuery({ queryKey: ["creances", "assignment-summary"], queryFn: getCreanceAssignmentSummary });
  const rows = query.data?.items ?? [];
  useEffect(() => {
    if (!query.data) return;
    const savedState = sessionStorage.getItem(CREANCES_SCROLL_KEY);
    if (savedState === null) return;
    const parsedState = JSON.parse(savedState) as { creanceId: string; rowOffset: number; scrollTop: number };
    const restorePosition = () => {
      const pageElement = pageRef.current;
      const scrollContainer = pageElement?.closest("main");
      const row = pageElement?.querySelector<HTMLElement>(`[data-creance-id="${parsedState.creanceId}"]`);
      if (!scrollContainer) return;
      if (row) {
        const currentOffset = row.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top;
        scrollContainer.scrollTop += currentOffset - parsedState.rowOffset;
      } else {
        scrollContainer.scrollTop = parsedState.scrollTop;
      }
      sessionStorage.removeItem(CREANCES_SCROLL_KEY);
    };
    const frame = requestAnimationFrame(() => requestAnimationFrame(restorePosition));
    const settledRestore = window.setTimeout(restorePosition, 150);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(settledRestore); };
  }, [query.data]);
  const rememberScrollPosition = (creanceId: string) => {
    const scrollContainer = pageRef.current?.closest("main");
    const row = pageRef.current?.querySelector<HTMLElement>(`[data-creance-id="${creanceId}"]`);
    if (scrollContainer && row) sessionStorage.setItem(CREANCES_SCROLL_KEY, JSON.stringify({
      creanceId,
      rowOffset: row.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top,
      scrollTop: scrollContainer.scrollTop,
    }));
  };
  if (query.isLoading) return <Loading />;
  if (!query.data) {
    const errorMessage = query.error instanceof Error ? query.error.message : "";
    const isFinalStepOracleError = atFinalStep && errorMessage.includes("RELANCESTEPINDEX") && errorMessage.includes("ORA-00904");
    if (isFinalStepOracleError) return <Card className="border-red-300 bg-red-50/60 dark:border-red-900 dark:bg-red-950/20"><div className="flex items-start gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"><TriangleAlert className="size-5" /></span><div className="min-w-0 flex-1"><h2 className="font-semibold text-red-800 dark:text-red-200">{t("backendDiagnostics.finalStepTitle")}</h2><p className="mt-1 text-sm text-red-700 dark:text-red-300">{t("backendDiagnostics.finalStepDescription")}</p><code className="mt-4 block overflow-x-auto rounded-lg border border-red-200 bg-background p-3 text-xs text-red-700 dark:border-red-900 dark:text-red-300">ORA-00904: &quot;CREANCE&quot;.&quot;RELANCESTEPINDEX&quot;: invalid identifier</code><div className="mt-4 rounded-lg border bg-background p-4 text-sm"><div className="font-semibold">{t("backendDiagnostics.backendTeam")}</div><p className="mt-1 text-muted-foreground">{t("backendDiagnostics.finalStepFix")}</p><code className="mt-2 block rounded bg-muted px-2.5 py-2 text-xs">&quot;creance&quot;.&quot;relanceStepIndex&quot;</code></div><Button variant="outline" className="mt-4" onClick={() => { setAtFinalStep(false); setPage(1); }}>{t("backendDiagnostics.showAll")}</Button></div></div></Card>;
    return <ErrorState message={errorMessage || undefined} />;
  }
  const activeFilterCount = [search.trim(), status !== "ALL", assignedUserId, unassigned, wilaya.trim(), clientType, minAmount, atFinalStep].filter(Boolean).length;
  const clearFilters = () => { setSearch(""); setStatus("ALL"); setAssignedUserId(""); setUnassigned(false); setWilaya(""); setClientType(""); setMinAmount(""); setAtFinalStep(false); setPage(1); };
  const canBulkAssign = user?.role === UserRole.ADMIN;
  const selectionEnabled = canBulkAssign && selectionMode;
  const agentOptions = user?.role === UserRole.ADMIN
    ? (usersQuery.data?.filter((entry) => entry.isActive).map((entry) => ({ id: entry.id, username: entry.username })) ?? [])
    : (assignmentSummaryQuery.data?.filter((entry) => entry.userId && entry.username).map((entry) => ({ id: entry.userId!, username: entry.username! })) ?? []);
  const selectedAgentName = agentOptions.find((entry) => entry.id === assignedUserId)?.username;
  const agentsLoading = user?.role === UserRole.ADMIN ? usersQuery.isLoading : assignmentSummaryQuery.isLoading;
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
  return <div ref={pageRef} className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold">{t("recovery.receivables")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("recovery.receivablesSummary", { count: query.data.pagination.total })}</p></div><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" disabled={exporting !== null}><Download className="size-4" />{exporting ? t("recovery.exporting") : t("recovery.export")}</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => void downloadExport("csv")}>{t("recovery.exportCsv")}</DropdownMenuItem><DropdownMenuItem onSelect={() => void downloadExport("xlsx")}>{t("recovery.exportXlsx")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
    <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><label className="relative block w-72"><Search className="absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-red-600" /><Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t("recovery.searchReceivables")} className="h-9 rounded-full border bg-background ps-9 focus-visible:border-red-500 focus-visible:ring-red-500/15" /></label><Button type="button" variant="outline" onClick={clearFilters} className="h-9 gap-2 rounded-full"><Filter className="size-4" />{t("recovery.clearFilters")}{activeFilterCount > 0 && <span className="flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-semibold text-white">{activeFilterCount}</span>}</Button></div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
        <Select value={wilaya || "ALL"} onValueChange={(value) => { setWilaya(value === "ALL" ? "" : value); setPage(1); }}><SelectTrigger aria-label={t("recovery.filterWilaya")} className={cn(pillTrigger, "w-56")}><span className="flex min-w-0 items-center gap-1.5"><MapPin className="size-4 shrink-0 text-muted-foreground" /><span className="shrink-0 text-muted-foreground">{t("recovery.wilaya")}:</span><span className="truncate font-semibold">{wilaya || t("clients.allWilayas")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("clients.allWilayas")}</SelectItem>{ALGERIA_WILAYAS.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        <Select value={clientType || "ALL"} onValueChange={(value) => { setClientType(value === "ALL" ? "" : value as typeof clientType); setPage(1); }}><SelectTrigger aria-label={t("recovery.filterType")} className={cn(pillTrigger, "w-52")}><span className="flex min-w-0 items-center gap-1.5"><Building2 className="size-4 shrink-0 text-muted-foreground" /><span className="shrink-0 text-muted-foreground">{t("recovery.type")}:</span><span className="truncate font-semibold">{clientType === "ORGANIZATION" ? t("recovery.organization") : clientType === "INDIVIDUAL" ? t("recovery.individual") : t("recovery.allTypes")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("recovery.allTypes")}</SelectItem><SelectItem value="ORGANIZATION">{t("recovery.organization")}</SelectItem><SelectItem value="INDIVIDUAL">{t("recovery.individual")}</SelectItem></SelectContent></Select>
        <Select value={assignedUserId || "ALL"} disabled={unassigned || agentsLoading} onValueChange={(value) => { setAssignedUserId(value === "ALL" ? "" : value); setPage(1); }}><SelectTrigger aria-label={t("recovery.filterAgent")} className={cn(pillTrigger, "w-52")}><span className="flex min-w-0 items-center gap-1.5"><UserRound className="size-4 shrink-0 text-muted-foreground" /><span className="shrink-0 text-muted-foreground">{t("common.agent")}:</span><span className="truncate font-semibold">{selectedAgentName ?? (user?.role === UserRole.USER ? t("recovery.myWork") : t("common.allAgents"))}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{user?.role === UserRole.USER ? t("recovery.myWork") : t("common.allAgents")}</SelectItem>{agentOptions.map((entry) => <SelectItem key={entry.id} value={entry.id}>{entry.username}</SelectItem>)}</SelectContent></Select>
        <Select value={minAmount || "ALL"} onValueChange={(value) => { setMinAmount(value === "ALL" ? "" : value); setPage(1); }}><SelectTrigger aria-label={t("recovery.minimumAmount")} className={cn(pillTrigger, "w-60")}><span className="flex min-w-0 items-center gap-1.5"><DollarSign className="size-4 shrink-0 text-muted-foreground" /><span className="shrink-0 text-muted-foreground">{t("clients.minDebtLabel")}:</span><span className="truncate font-semibold">{minAmount ? `≥ ${Number(minAmount).toLocaleString("en-US")} DZD` : t("clients.allAmounts")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("clients.allAmounts")}</SelectItem><SelectItem value="100000">≥ 100,000 DZD</SelectItem><SelectItem value="200000">≥ 200,000 DZD</SelectItem><SelectItem value="500000">≥ 500,000 DZD</SelectItem><SelectItem value="1000000">≥ 1,000,000 DZD</SelectItem></SelectContent></Select>
        <Select value={status} onValueChange={(value) => { setStatus(value as CreanceStatus | "ALL"); setPage(1); }}><SelectTrigger aria-label={t("recovery.filterStatus")} className={cn(pillTrigger, "w-56")}><span className="flex min-w-0 items-center gap-1.5"><FileText className="size-4 shrink-0 text-muted-foreground" /><span className="shrink-0 text-muted-foreground">{t("recovery.status")}:</span><span className="truncate font-semibold">{status === "ALL" ? t("common.allStatuses") : t(`status.${status}`)}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("common.allStatuses")}</SelectItem>{(Object.keys(STATUS_CLASSES) as CreanceStatus[]).map((value) => <SelectItem key={value} value={value}>{t(`status.${value}`)}</SelectItem>)}</SelectContent></Select>
        <button onClick={() => { setUnassigned((value) => !value); setAssignedUserId(""); setPage(1); }} className={cn(pillTrigger, "inline-flex w-40 items-center justify-center gap-1.5 text-sm font-medium", unassigned && "border-red-600 bg-red-600 text-white")}><UserRound className={cn("size-4", !unassigned && "text-muted-foreground")} />{t("common.unassigned")}</button>
        <button onClick={() => { setAtFinalStep((value) => !value); setPage(1); }} className={cn(pillTrigger, "inline-flex w-56 items-center justify-center gap-1.5 text-sm font-medium", atFinalStep && "border-red-600 bg-red-600 text-white")}><Flag className={cn("size-4", !atFinalStep && "text-muted-foreground")} />{t("recovery.finalStepOnly")}</button>
        </div>
      </div>
    </div>
    {canBulkAssign && <div className="flex justify-start"><Button variant={selectionMode ? "default" : "outline"} onClick={() => { setSelectionMode((value) => !value); setSelectedIds([]); }}><ListChecks className="size-4" />{selectionMode ? t("recovery.exitSelectionMode") : t("recovery.selectionMode")}</Button></div>}
    {selectionEnabled && selectedIds.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 dark:border-red-950 dark:bg-red-950/20"><span className="text-sm font-semibold">{t("recovery.selectedCount", { count: selectedIds.length })}</span><div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>{t("recovery.clearSelection")}</Button><Button size="sm" onClick={() => setBulkDialogOpen(true)}><UserRound className="size-4" />{t("recovery.assignSelected")}</Button></div></div>}
    <Dialog open={bulkDialogOpen} onOpenChange={setBulkDialogOpen}><DialogContent><DialogHeader><DialogTitle>{t("recovery.bulkAssignTitle")}</DialogTitle><DialogDescription>{t("recovery.bulkAssignDescription", { count: selectedIds.length })}</DialogDescription></DialogHeader><div><div className="mb-2 text-sm font-semibold">{t("recovery.activeUsers")}</div>{usersQuery.isLoading && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("common.loading")}</div>}{usersQuery.isError && <div className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{t("recovery.usersLoadFailed")}</div>}<div className="max-h-72 space-y-2 overflow-y-auto pe-1">{usersQuery.data?.filter((entry) => entry.isActive).map((entry) => <button type="button" key={entry.id} onClick={() => setTargetUserId(entry.id)} className={cn("flex w-full items-center gap-3 rounded-lg border p-3 text-start transition", targetUserId === entry.id ? "border-red-600 bg-red-50 ring-2 ring-red-600/15 dark:bg-red-950/30" : "hover:border-red-300 hover:bg-muted/50")}><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-600 font-semibold text-white">{entry.username.charAt(0).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{entry.username}</span><span className="block text-xs text-muted-foreground">{t(`roles.${entry.role}`)}</span></span><span className={cn("size-4 rounded-full border-2", targetUserId === entry.id ? "border-red-600 bg-red-600 ring-2 ring-white" : "border-muted-foreground/40")} /></button>)}</div>{usersQuery.data && usersQuery.data.filter((entry) => entry.isActive).length === 0 && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("recovery.noActiveUsers")}</div>}</div><DialogFooter><Button variant="outline" onClick={() => setBulkDialogOpen(false)}>{t("common.cancel")}</Button><Button onClick={() => void submitBulkAssignment()} disabled={!targetUserId || assigning}>{assigning ? t("recovery.assigning") : t("common.confirm")}</Button></DialogFooter></DialogContent></Dialog>
    <Card className="overflow-hidden p-0">
      <div className={cn("grid gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase text-muted-foreground", selectionEnabled ? "grid-cols-[32px_1.4fr_1fr_1fr_1fr_1fr_24px]" : "grid-cols-[1.4fr_1fr_1fr_1fr_1fr_24px]")}>
        {selectionEnabled && <span><input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} aria-label={t("recovery.selectAllPage")} className="size-4 accent-red-600" /></span>}
        <span>{t("recovery.client")}</span><span>{t("recovery.account")}</span><span>{t("recovery.amount")}</span><span>{t("recovery.status")}</span><span>{t("recovery.journey")}</span><span />
      </div>
      {rows.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">{t("recovery.noFilterMatch")}</div>}
      {rows.map((item: CreanceFull) => <div key={item.id} data-creance-id={item.id} className={cn("grid items-center gap-3 border-b px-4 py-3.5 text-sm last:border-0 hover:bg-red-50/50 dark:hover:bg-red-950/10", selectionEnabled ? "grid-cols-[32px_1.4fr_1fr_1fr_1fr_1fr_24px]" : "grid-cols-[1.4fr_1fr_1fr_1fr_1fr_24px]")}>
        {selectionEnabled && <span><input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => toggleSelection(item.id)} aria-label={t("recovery.selectReceivable", { reference: item.account.custcode ?? "—" })} className="size-4 accent-red-600" /></span>}
        <Link href={`/creances/${item.id}`} onClick={() => rememberScrollPosition(item.id)} className="contents"><span className="flex min-w-0 items-center gap-2.5"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-red-600 text-xs font-bold text-white">{(item.account.client.displayName?.trim().charAt(0) || "?").toUpperCase()}</span><span className="truncate font-medium">{item.account.client.displayName ?? "—"}</span></span><span className="font-mono text-red-600">{item.account.custcode ?? "—"}</span><span className="font-mono font-semibold">{formatAmount(item.amount)}</span><StatusPill status={item.status} /><span className="text-xs font-semibold text-muted-foreground">{t("recovery.track", { track: item.relanceTrackId.replace("TRACK_", "") })}</span><ChevronRight className="size-4 text-muted-foreground" /></Link>
      </div>)}
    </Card>
    <PaginationControls page={page} pageSize={pageSize} totalPages={query.data.pagination.totalPages} hasPrevious={query.data.pagination.hasPrevious} hasNext={query.data.pagination.hasNext} onPageChange={setPage} onPageSizeChange={(value) => { setPageSize(value); setPage(1); }} />
  </div>;
}
