"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { UserRound } from "lucide-react";
import { getAccount } from "@/lib/api/accounts";
import { getClient } from "@/lib/api/clients";
import { getCreance, getCreanceAssignmentSummary } from "@/lib/api/creances";
import { CreanceDocuments } from "@/components/creance/creance-documents";
import { CreancePayments } from "@/components/payment/creance-payments";
import { CreanceActions, InteractionsPanel } from "@/components/recovery/creance-workflow";
import {
  ACTION_KEYS,
  ACTOR_KEYS,
  BillingReferences,
  Card,
  ErrorState,
  formatTrackLabel,
  Info,
  isTerminalCreance,
  Loading,
  Metric,
  resolvedAssignedName,
  StatusPill,
  Timeline,
} from "@/components/recovery/recovery-shared";
import { useLocale } from "@/lib/i18n/locale-context";
import { useSession } from "@/lib/auth/session-context";
import { formatAmount, formatDate } from "@/lib/format";
import { UserRole } from "@/types/user";

export function CreanceRecoveryPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const { t } = useLocale();
  const query = useQuery({ queryKey: ["creance", id], queryFn: () => getCreance(id), enabled: Boolean(id) });
  const assignmentSummaryQuery = useQuery({
    queryKey: ["creances", "assignment-summary"],
    queryFn: getCreanceAssignmentSummary,
  });
  const accountId = query.data?.account.id;
  const clientId = query.data?.account.client.id;
  const accountDetailsQuery = useQuery({
    queryKey: ["account", accountId],
    queryFn: () => getAccount(accountId!),
    enabled: Boolean(accountId),
  });
  const clientDetailsQuery = useQuery({
    queryKey: ["client", clientId],
    queryFn: () => getClient(clientId!),
    enabled: Boolean(clientId),
  });

  useEffect(() => {
    const navigateToHash = () => {
      if (window.location.hash !== "#actions" && window.location.hash !== "#account-receivables") return;
      requestAnimationFrame(() => {
        const target = document.querySelector<HTMLElement>(window.location.hash);
        if (!target) return;
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        if (window.location.hash === "#actions") {
          const trigger = target.querySelector<HTMLButtonElement>("[data-quick-action-trigger]");
          if (trigger) {
            trigger.click();
            requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-quick-action-input]")?.focus()));
          } else {
            target.focus({ preventScroll: true });
          }
        }
      });
    };
    navigateToHash();
    window.addEventListener("hashchange", navigateToHash);
    return () => window.removeEventListener("hashchange", navigateToHash);
  }, [query.data?.id]);

  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;

  const item = query.data;
  const client = item.account.client;
  const clientDetails = clientDetailsQuery.data;
  const accountDetails = accountDetailsQuery.data;
  const reference = item.reference ?? item.cardNum ?? "—";
  const agentName = resolvedAssignedName(
    item.assignedUserId,
    assignmentSummaryQuery.data,
    t("recovery.unassignedAgent"),
    t("common.agent"),
  );
  const canWriteAssignedWork = user?.role === UserRole.ADMIN || item.assignedUserId === user?.id;

  return (
    <div className="space-y-5">
      <div className="text-sm text-muted-foreground">
        <Link href="/clients" className="text-red-600 hover:underline">{t("recovery.clients")}</Link>
        <span className="mx-2">›</span>
        <Link href={`/clients/${client.id}`} className="text-red-600 hover:underline">{client.displayName}</Link>
        <span className="mx-2">›</span>
        <Link href={`/accounts/${item.account.id}`} className="font-mono font-semibold text-foreground hover:underline">{item.account.custcode}</Link>
        <span className="mx-2">›</span>
        <span className="font-mono">{reference}</span>
      </div>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <h1 className="text-2xl font-bold">{client?.displayName ?? "—"}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Link href={`/accounts/${item.account.id}`} className="font-mono font-semibold text-foreground hover:underline">
                {item.account.custcode ?? "—"}
              </Link>
              <span>·</span>
              <StatusPill status={item.status} />
              <span>·</span>
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-3.5" />
                {t("recovery.assigned")}: <span className="font-medium text-foreground">{agentName}</span>
              </span>
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <span className="h-fit rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {t("recovery.track", { track: formatTrackLabel(item.relanceTrackId) })}
            </span>
            <CreanceActions creance={item} />
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Metric label={t("recovery.originalTotal")} value={formatAmount(item.originalTotal)} hint={t("recovery.originalTotalHint")} />
          <Metric
            label={isTerminalCreance(item.status) ? t("recovery.billingInferredPaid") : t("recovery.confirmedPayments")}
            value={formatAmount(item.paidAmount)}
            hint={isTerminalCreance(item.status) ? t("recovery.paidAmountTerminalHint") : t("recovery.paidAmountActiveHint")}
          />
          <Metric label={t("recovery.remainingAmount")} value={formatAmount(item.remainingAmount)} accent hint={isTerminalCreance(item.status) ? t("recovery.remainingAmountTerminalHint") : t("recovery.remainingAmountActiveHint")} />
          <Metric label={t("recovery.unpaidInvoices")} value={String(item.unpaidInvoiceCount)} />
          <Metric label={t("recovery.synced")} value={formatDate(item.lastSyncedAt)} />
        </div>
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{t("recovery.recoveryProgress")}</h2>
              <span className="text-xs text-muted-foreground">
                {t("recovery.daysSinceCreation", { count: item.relanceProgress.daysSinceCreation })}
              </span>
            </div>
            <Timeline steps={item.relanceProgress.steps} nextPercent={item.relanceProgress.nextStep?.progressPercent ?? null} />
            {item.relanceProgress.nextStep && (
              <div className="mt-5 rounded-lg border border-red-100 bg-red-50/60 p-3 text-sm dark:border-red-950 dark:bg-red-950/20">
                <span className="font-semibold">{t("recovery.nextStep")}</span>{" "}
                {t(ACTION_KEYS[item.relanceProgress.nextStep.actionLabel])}
                {" · "}
                {t(ACTOR_KEYS[item.relanceProgress.nextStep.actor])}
                {" · "}
                {t("recovery.inDays", { count: item.relanceProgress.nextStep.daysRemaining })}
              </div>
            )}
          </Card>
          <section id="actions" className="scroll-mt-24" tabIndex={-1}>
            <Card>
              <InteractionsPanel creanceId={item.id} canAdd={canWriteAssignedWork} />
            </Card>
          </section>
          <Card>
            <h2 className="mb-4 font-semibold">{t("recovery.documents")}</h2>
            <CreanceDocuments creanceId={item.id} canUpload={canWriteAssignedWork} />
          </Card>
          <Card>
            <h2 className="mb-4 font-semibold">{t("paymentHistory.title")}</h2>
            <CreancePayments creanceId={item.id} />
          </Card>
        </div>
        <aside className="space-y-5">
          <Card>
            <h2 className="font-semibold">{t("recovery.fileInformation")}</h2>
            <div className="mt-4 space-y-3">
              <Info label={t("recovery.createdOn")} value={formatDate(item.createdAt)} />
            </div>
          </Card>
          <Card>
            <h2 className="font-semibold">{t("recovery.clientInformation")}</h2>
            {clientDetailsQuery.isLoading ? (
              <p className="mt-4 text-sm text-muted-foreground">{t("common.loading")}</p>
            ) : clientDetailsQuery.isError ? (
              <p className="mt-4 text-sm text-destructive">{t("recovery.loadError")}</p>
            ) : (
              <div className="mt-4 space-y-3">
                <Info label={t("recovery.type")} value={clientDetails?.type === "ORGANIZATION" ? t("recovery.organization") : clientDetails?.type === "INDIVIDUAL" ? t("recovery.individual") : "—"} />
                <Info label={t("recovery.registryNumber")} value={clientDetails?.registryNumber ?? "—"} />
                <Info label={t("recovery.contact")} value={clientDetails?.contactName ?? "—"} />
                <Info label={t("recovery.wilaya")} value={clientDetails?.wilaya ?? "—"} />
                <Info label={t("recovery.address")} value={clientDetails?.address ?? "—"} />
              </div>
            )}
          </Card>
          <section id="account-receivables" className="scroll-mt-24" tabIndex={-1}>
            <Card>
              <h2 className="font-semibold">{t("recovery.accountInformation")}</h2>
              {accountDetailsQuery.isLoading ? (
              <p className="mt-4 text-sm text-muted-foreground">{t("common.loading")}</p>
            ) : accountDetailsQuery.isError ? (
              <p className="mt-4 text-sm text-destructive">{t("recovery.loadError")}</p>
            ) : (
              <div className="mt-4 space-y-3">
                <Info label={t("recovery.commercialCode")} value={accountDetails?.commercialCode ?? "—"} />
                <Info label={t("recovery.accountGroup")} value={accountDetails?.csGroup ?? "—"} />
                <Info label={t("recovery.activation")} value={formatDate(accountDetails?.accountActiveDate)} />
                <Info label={t("recovery.paidInvoices")} value={accountDetails?.paidInvoiceCount?.toString() ?? "—"} />
                {accountDetails && <BillingReferences account={accountDetails} />}
              </div>
              )}
            </Card>
          </section>
          <Card>
            <h2 className="font-semibold">{t("recovery.assignment")}</h2>
            <div className="mt-4 flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-600 text-sm font-semibold text-white">
                {agentName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="truncate font-medium">{agentName}</div>
                <div className="text-xs text-muted-foreground">{t("recovery.recoveryAgent")}</div>
              </div>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
