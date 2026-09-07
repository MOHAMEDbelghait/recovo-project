"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronDown, ChevronRight, FileText, TriangleAlert } from "lucide-react";
import { getAccount } from "@/lib/api/accounts";
import { listInteractions } from "@/lib/api/interactions";
import { getCreanceAssignmentSummary, type CreanceAssignmentSummary } from "@/lib/api/creances";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, ListSkeleton } from "@/components/ui/loading-states";
import { CreanceRowActions } from "@/components/recovery/creance-workflow";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/locale-context";
import type { AccountCreanceItem, AccountDetail, AccountStatus } from "@/types/account";
import type { ClientAccountSummary, ClientCreanceItem } from "@/types/client";
import type { CreanceStatus, RelanceActionLabel, RelanceActor, RelanceProgressStep } from "@/types/creance";
import type { MessageKey } from "@/lib/i18n/t";

export const ACTION_KEYS: Record<RelanceActionLabel, MessageKey> = {
  COLLECT_DATA_DES: "recovery.actionCollectData",
  REMINDER_MAIL_CALL: "recovery.actionMailCall",
  REMINDER_MAIL_CALL_2: "recovery.actionMailCall2",
  REMINDER_LETTER: "recovery.actionLetter",
  REMINDER_LETTER_1: "recovery.actionLetter1",
  REMINDER_LETTER_2: "recovery.actionLetter2",
  REMINDER_SMS: "recovery.actionSms",
  REMINDER_SMS_2: "recovery.actionSms2",
  INITIATE_AMICABLE_RECOVERY: "recovery.actionAmicable",
  REFRESH_CONTACT_LIST: "recovery.actionRefreshContacts",
  NOTICE_SERVED_BY_BAILIFF: "recovery.actionBailiff",
  LEGAL_ACTION: "recovery.actionLegal",
};

export const ACTOR_KEYS: Record<RelanceActor, MessageKey> = {
  BDC: "recovery.actorBdc",
  ANEP: "recovery.actorAnep",
  ALGERIE_POSTE: "recovery.actorPost",
  COLLECTION_AGENCY: "recovery.actorCollectionAgency",
  LAWYER: "recovery.actorLawyer",
};

const STATUS_CLASSES: Record<CreanceStatus, string> = {
  PENDING: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  IN_PROGRESS: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
  PROMISED: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  PAID: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  DISPUTED: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
  LEGAL: "bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900",
  UNRECOVERED: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  WRITTEN_OFF: "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100",
};

const ACCOUNT_STATUS_CLASSES: Record<AccountStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  ACTIVE_WITH_DEBTS: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  DEACTIVATED: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

export const pillTrigger = "h-9 w-auto! rounded-full border bg-background px-3.5 shadow-none";

export const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <section className={cn("rounded-xl border bg-card p-5 shadow-sm shadow-slate-950/[0.02]", className)}>{children}</section>
);

export const StatusPill = ({ status }: { status: CreanceStatus | null }) => {
  const { t } = useLocale();
  return status ? (
    <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", STATUS_CLASSES[status])}>
      <span className="size-1.5 rounded-full bg-current" />{t(`status.${status}`)}
    </span>
  ) : (
    <span className="text-sm text-muted-foreground">—</span>
  );
};

export const AccountStatusPill = ({ status }: { status: AccountStatus }) => {
  const { t } = useLocale();
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", ACCOUNT_STATUS_CLASSES[status])}>
      <span className="size-1.5 rounded-full bg-current" />
      {t(`accountStatus.${status}`)}
    </span>
  );
};

export const Metric = ({ label, value, accent, hint }: { label: string; value: string; accent?: boolean; hint?: string }) => {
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
      <div className="mt-1 font-mono text-lg font-bold tabular-nums">{value}</div>
    </div>
  );
};

export const Info = ({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) => (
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

export const Loading = () => <PageSkeleton />;

export const ErrorState = ({ message }: { message?: string }) => {
  const { t } = useLocale();
  return <Card className="border-destructive/30 text-sm text-destructive">{message ?? t("recovery.loadError")}</Card>;
};

export const resolvedAssignedName = (
  assignedUserId: string | null,
  summary: CreanceAssignmentSummary[] | undefined,
  unassignedLabel: string,
  fallbackLabel: string,
) =>
  assignedUserId
    ? summary?.find((entry) => entry.userId === assignedUserId)?.username ?? fallbackLabel
    : unassignedLabel;

const TERMINAL_CREANCE_STATUSES: CreanceStatus[] = ["PAID", "UNRECOVERED", "WRITTEN_OFF"];

export const isTerminalCreance = (status: CreanceStatus) => TERMINAL_CREANCE_STATUSES.includes(status);

export const PaginationControls = ({
  page,
  pageSize,
  totalPages,
  hasPrevious,
  hasNext,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) => {
  const { t } = useLocale();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span>{t("common.pageSize")}</span>
        <Select value={String(pageSize)} onValueChange={(value) => onPageSizeChange(Number(value))}>
          <SelectTrigger aria-label={t("common.pageSize")} className="h-8 w-24 rounded-full border bg-background px-3 font-semibold text-foreground shadow-none">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0">
            <SelectItem value="10">10</SelectItem>
            <SelectItem value="20">20</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={!hasPrevious}>
          {t("clients.previous")}
        </Button>
        <span className="text-sm text-muted-foreground">{t("clients.page", { page, totalPages: Math.max(totalPages, 1) })}</span>
        <Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={!hasNext}>
          {t("clients.next")}
        </Button>
      </div>
    </div>
  );
};

type NestedCreance = ClientCreanceItem | AccountCreanceItem;

const interactionLabelKey = (type: "SMS" | "CALL" | "EMAIL" | "VISIT" | "COURIER" | "MISE_EN_DEMEURE") =>
  ({ CALL: "call", EMAIL: "email", SMS: "sms", VISIT: "visit", COURIER: "courier", MISE_EN_DEMEURE: "miseEnDemeure" } as const)[type];

function NestedCreanceDetails({ item }: { item: NestedCreance }) {
  const { t } = useLocale();
  const interactionsQuery = useQuery({ queryKey: ["interactions", item.id], queryFn: () => listInteractions(item.id) });
  const interactions = interactionsQuery.data?.items.slice(0, 3) ?? [];
  return (
    <div className="border-t bg-muted/20 px-5 py-5 animate-in fade-in slide-in-from-top-1 duration-200 sm:px-7">
      <div className="grid gap-6 lg:grid-cols-2 lg:divide-x rtl:lg:divide-x-reverse">
        <div className="lg:pe-7">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("workflow.interactionHistory")}</h4>
          {interactionsQuery.isLoading && <ListSkeleton className="mt-4" />}
          {interactionsQuery.isError && <p className="mt-4 text-sm text-destructive">{t("workflow.interactionsLoadFailed")}</p>}
          {!interactionsQuery.isLoading && !interactionsQuery.isError && interactions.length === 0 && (
            <EmptyState bordered={false} className="py-4" title={t("workflow.noInteractions")} />
          )}
          <div className="mt-2 divide-y">
            {interactions.map((interaction) => (
              <div key={interaction.id} className="py-3 first:pt-2">
                <div className="flex items-center justify-between gap-3">
                  <strong className="text-sm">{t(`workflow.${interactionLabelKey(interaction.type)}`)}</strong>
                  <span className="text-xs text-muted-foreground">{formatDate(interaction.createdAt)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{interaction.notes}</p>
              </div>
            ))}
          </div>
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
            <strong className="font-mono tabular-nums">{formatAmount(item.originalTotal)}</strong>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="cursor-help text-muted-foreground underline decoration-dotted underline-offset-2">
                  {isTerminalCreance(item.status) ? t("recovery.billingInferredPaid") : t("recovery.confirmedPayments")}
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <p className="text-xs">{isTerminalCreance(item.status) ? t("recovery.paidAmountTerminalHint") : t("recovery.paidAmountActiveHint")}</p>
              </TooltipContent>
            </Tooltip>
            <strong className="font-mono tabular-nums text-emerald-600">{formatAmount(item.paidAmount)}</strong>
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
            <strong className="font-mono tabular-nums">{formatAmount(item.remainingAmount)}</strong>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground">{t("recovery.unpaidInvoices")}</span>
            <strong className="tabular-nums">{item.unpaidInvoiceCount}</strong>
          </div>
          <div className="flex justify-end border-t pt-3">
            <Link href={`/creances/${item.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-red-600 hover:text-red-700">
              {t("recovery.openFile")}
              <ChevronRight className="size-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CreanceRows({ items, expandable = false, embedded = false }: { items: NestedCreance[]; expandable?: boolean; embedded?: boolean }) {
  const { t } = useLocale();
  const assignmentSummaryQuery = useQuery({ queryKey: ["creances", "assignment-summary"], queryFn: getCreanceAssignmentSummary });
  const [expanded, setExpanded] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!expanded) return;
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => rowRefs.current[expanded]?.scrollIntoView({ behavior: "smooth", block: "start" })),
    );
    return () => cancelAnimationFrame(frame);
  }, [expanded]);

  const gridCols = "grid-cols-[minmax(140px,1fr)_120px_1fr_minmax(120px,auto)_28px_40px]";

  const rows = (
    <>
      <div className={cn("grid gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground", gridCols)}>
        <span className="text-end">{t("recovery.amount")}</span>
        <span>{t("recovery.status")}</span>
        <span>{t("recovery.assigned")}</span>
        <span>{t("recovery.synced")}</span>
        <span />
        <span />
      </div>
      {items.length === 0 && (
        <EmptyState
          icon={FileText}
          className="py-10"
          title={t("recovery.noReceivables")}
        />
      )}
      {items.map((item) => (
        <div key={item.id} ref={(node) => { rowRefs.current[item.id] = node; }} className="scroll-mt-28 border-b last:border-0">
          <div
            role={expandable ? "button" : undefined}
            tabIndex={expandable ? 0 : undefined}
            aria-expanded={expandable ? expanded === item.id : undefined}
            onClick={expandable ? () => setExpanded(expanded === item.id ? null : item.id) : undefined}
            onKeyDown={
              expandable
                ? (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setExpanded(expanded === item.id ? null : item.id);
                    }
                  }
                : undefined
            }
            className={cn(
              "group grid items-center gap-3 px-4 py-3.5 transition-colors hover:bg-red-50/50 dark:hover:bg-red-950/10",
              gridCols,
              expandable && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500",
              expanded === item.id && "bg-red-50/65 dark:bg-red-950/20",
            )}
          >
            <Link
              href={`/creances/${item.id}`}
              onClick={(event) => event.stopPropagation()}
              className={cn(
                "w-full text-end font-mono text-sm font-semibold tabular-nums hover:text-red-600 hover:underline",
                expanded === item.id && "text-red-600",
              )}
            >
              {formatAmount(item.amount)}
            </Link>
            <StatusPill status={item.status} />
            <span className="truncate text-sm">{resolvedAssignedName(item.assignedUserId, assignmentSummaryQuery.data, t("recovery.unassignedAgent"), t("common.agent"))}</span>
            <span className="text-sm text-muted-foreground">{formatDate(item.lastSyncedAt)}</span>
            {expandable ? (
              <span className="flex size-7 items-center justify-center rounded-full transition-colors group-hover:bg-background" aria-label={t("recovery.showDetails")}>
                <ChevronDown className={cn("size-4 transition-transform duration-200", expanded === item.id && "rotate-180 text-red-600")} />
              </span>
            ) : (
              <Link href={`/creances/${item.id}`}>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            )}
            <div className="flex justify-end">
              <CreanceRowActions creance={item} />
            </div>
          </div>
          {expanded === item.id && <NestedCreanceDetails item={item} />}
        </div>
      ))}
    </>
  );

  return embedded ? <div className="overflow-hidden">{rows}</div> : <Card className="overflow-hidden p-0">{rows}</Card>;
}

export function ClientAccountRow({
  account,
  expanded,
  hasActiveAccount,
  onToggle,
}: {
  account: ClientAccountSummary;
  expanded: boolean;
  hasActiveAccount: boolean;
  onToggle: () => void;
}) {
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

  const gridCols = "grid-cols-[minmax(140px,1fr)_90px_minmax(140px,1fr)_120px_28px]";

  return (
    <div
      ref={accountRef}
      className={cn(
        "scroll-mt-28 border-b border-s-4 border-s-transparent transition-all last:border-b-0",
        expanded && "border-y border-y-red-200 border-s-red-600 bg-red-50/25 dark:border-y-red-900 dark:bg-red-950/10",
        hasActiveAccount && !expanded && "opacity-60 hover:opacity-100",
      )}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className={cn(
          "grid w-full items-center gap-4 px-5 py-4 text-start transition-colors hover:bg-red-50/40 dark:hover:bg-red-950/10",
          gridCols,
          expanded && "bg-red-50/75 dark:bg-red-950/25",
        )}
      >
        <strong className="font-mono text-sm text-red-600">{account.custcode}</strong>
        <span className="text-sm">{account.creanceCount}</span>
        <strong className="text-end font-mono text-sm font-semibold tabular-nums">{formatAmount(account.total)}</strong>
        <StatusPill status={account.status} />
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform duration-200", expanded && "rotate-180 text-red-600")} />
      </button>
      {expanded && (
        <div className="space-y-5 border-t bg-muted/15 px-5 py-5 animate-in fade-in slide-in-from-top-1 duration-200 sm:px-7">
          {detailsQuery.isLoading && <ListSkeleton rows={4} className="py-2" />}
          {detailsQuery.isError && <ErrorState message={detailsQuery.error instanceof Error ? detailsQuery.error.message : undefined} />}
          {detailsQuery.data && (
            <>
              <div className="flex items-center gap-2 border-b border-red-100 pb-3 text-sm dark:border-red-950">
                <span className="size-2 rounded-full bg-red-600" />
                <span className="font-medium text-muted-foreground">{t("recovery.custcode")}</span>
                <strong className="font-mono text-red-600">{detailsQuery.data.custcode}</strong>
              </div>
              <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
                <Info label={t("recovery.commercialCode")} value={detailsQuery.data.commercialCode ?? "—"} />
                <Info label={t("recovery.activation")} value={formatDate(detailsQuery.data.accountActiveDate)} />
                <Info label={t("recovery.paidInvoices")} value={detailsQuery.data.paidInvoiceCount?.toString() ?? "—"} />
              </div>
              <div className="overflow-hidden border-t pt-4">
                <h3 className="pb-3 font-semibold">
                  {t("recovery.accountReceivables")}{" "}
                  <span className="ms-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-300">
                    {detailsQuery.data.creances.length}
                  </span>
                </h3>
                <CreanceRows items={detailsQuery.data.creances} expandable embedded />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function BillingReferences({ account }: { account: AccountDetail }) {
  const { t } = useLocale();
  return (
    <Card className="p-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between p-5 [&::-webkit-details-marker]:hidden">
          <h2 className="font-semibold">{t("recovery.billingReferences")}</h2>
          <ChevronDown className="size-5 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t p-5">
          <p className="mb-4 text-sm text-muted-foreground">{t("recovery.billingReferencesHint")}</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Info label={t("recovery.totalInvoices")} value={formatAmount(account.totalFactureRaw)} />
            <Info label={t("recovery.directPaymentInvoices")} value={formatAmount(account.totalFactureDp)} />
            <Info label={t("recovery.collectionInvoices")} value={formatAmount(account.totalFactureCo)} />
            <Info label={t("recovery.totalGuarantees")} value={formatAmount(account.totalGcRaw)} />
          </div>
        </div>
      </details>
    </Card>
  );
}

export const Timeline = ({ steps, nextPercent }: { steps: RelanceProgressStep[]; nextPercent: number | null }) => {
  const { t } = useLocale();
  return (
    <div className="mt-7 overflow-x-auto pb-2">
      <div
        className="relative grid min-w-[680px]"
        style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(110px, 1fr))` }}
      >
        <span className="absolute inset-x-12 top-4 h-0.5 bg-red-200 dark:bg-red-950" />
        {steps.map((step) => (
          <div key={step.stepIndex} className="relative z-10 px-2 text-center">
            <span
              className={cn(
                "mx-auto flex size-8 items-center justify-center rounded-full border-2 text-xs font-bold",
                step.completed ? "border-red-600 bg-red-600 text-white" : "border-red-600 bg-card text-red-600",
              )}
            >
              {step.completed && !step.isCurrent ? "✓" : step.stepIndex + 1}
            </span>
            <div className="mt-2 text-xs font-semibold">{t(ACTION_KEYS[step.actionLabel])}</div>
            <div className="mt-1 text-[10px] text-muted-foreground">
              {t("recovery.dayOffset", { days: step.daysSinceCreation })} · {t(ACTOR_KEYS[step.actor])}
            </div>
            {step.isCurrent && nextPercent !== null && (
              <div className="mx-auto mt-2 h-1.5 max-w-20 overflow-hidden rounded-full bg-muted">
                <span className="block h-full bg-red-600" style={{ width: `${nextPercent}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
