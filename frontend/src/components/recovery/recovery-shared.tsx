"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileText } from "lucide-react";
import { listInteractions } from "@/lib/api/interactions";
import { getCreanceAssignmentSummary, type CreanceAssignmentSummary } from "@/lib/api/creances";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSkeleton, ListSkeleton } from "@/components/ui/loading-states";
import { CreanceRowActions } from "@/components/recovery/creance-workflow";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/locale-context";
import type { AccountCreanceItem, AccountDetail } from "@/types/account";
import type { ClientCreanceItem } from "@/types/client";
import type { CreanceStatus, RelanceActor, RelanceProgressStep } from "@/types/creance";
import type { MessageKey } from "@/lib/i18n/t";
import { RECOVERY_ACTION_TYPE_LABELS } from "@/types/recovery-process";

export const ACTION_KEYS: Record<string, MessageKey> = {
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

/** Returns the user-facing label for a step action. */
export const formatActionLabel = (t: (key: MessageKey) => string, label: string | null | undefined): string => {
  if (!label) return "—";
  const action = RECOVERY_ACTION_TYPE_LABELS[label as keyof typeof RECOVERY_ACTION_TYPE_LABELS];
  if (action) return action;
  const i18nKey = ACTION_KEYS[label];
  return i18nKey ? t(i18nKey) : label;
};

/** Returns the user-facing label for an actor. */
export const formatActor = (t: (key: MessageKey) => string, actor: RelanceActor | string | null | undefined): string => {
  if (!actor) return "—";
  const i18nKey = (ACTOR_KEYS as Record<string, MessageKey>)[actor];
  return i18nKey ? t(i18nKey) : actor;
};

const STATUS_PRESENTATION: Record<CreanceStatus, { tone: StatusTone; className?: string }> = {
  PENDING: { tone: "pending" },
  IN_PROGRESS: { tone: "in-progress" },
  PROMISED: { tone: "warning" },
  PAID: { tone: "success" },
  DISPUTED: { tone: "information", className: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300" },
  LEGAL: { tone: "neutral", className: "bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900" },
  UNRECOVERED: { tone: "destructive" },
  WRITTEN_OFF: { tone: "neutral", className: "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100" },
};

export const pillTrigger = "h-9 w-auto! rounded-full border bg-background px-3.5 shadow-none";

export const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <section className={cn("rounded-xl border bg-card p-5 shadow-sm shadow-slate-950/[0.02]", className)}>{children}</section>
);

export const StatusPill = ({ status }: { status: CreanceStatus | null }) => {
  const { t } = useLocale();
  return status ? (
    <StatusBadge tone={STATUS_PRESENTATION[status].tone} className={STATUS_PRESENTATION[status].className}>
      {t(`status.${status}`)}
    </StatusBadge>
  ) : (
    <span className="text-sm text-muted-foreground">—</span>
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
            <button type="button" className={cn(labelClass, "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>{label}</button>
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
          <button type="button" className="cursor-help rounded-sm text-[10px] font-semibold uppercase tracking-wide text-muted-foreground underline decoration-dotted underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {label}
          </button>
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
    <nav aria-label="Pagination" className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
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
      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <Button variant="outline" size="sm" aria-label={t("clients.previous")} onClick={() => onPageChange(page - 1)} disabled={!hasPrevious}>
          {t("clients.previous")}
        </Button>
        <span className="text-sm text-muted-foreground">{t("clients.page", { page, totalPages: Math.max(totalPages, 1) })}</span>
        <Button variant="outline" size="sm" aria-label={t("clients.next")} onClick={() => onPageChange(page + 1)} disabled={!hasNext}>
          {t("clients.next")}
        </Button>
      </div>
    </nav>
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

  const gridCols = "grid-cols-[repeat(4,minmax(140px,1fr))_28px_40px]";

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

  const content = <div className="overflow-x-auto">{rows}</div>;
  return embedded ? content : <Card className="overflow-hidden p-0">{content}</Card>;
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
            <div className="mt-2 text-xs font-semibold">{formatActionLabel(t, step.actionLabel)}</div>
            <div className="mt-1 text-[10px] text-muted-foreground">
              {t("recovery.dayOffset", { days: step.daysSinceCreation })} · {formatActor(t, step.actor)}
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
