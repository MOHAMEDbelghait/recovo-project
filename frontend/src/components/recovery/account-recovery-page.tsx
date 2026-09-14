"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getAccount } from "@/lib/api/accounts";
import { getClient } from "@/lib/api/clients";
import { getCreanceAssignmentSummary } from "@/lib/api/creances";
import { AccountPayments } from "@/components/payment/account-payments";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BillingReferences, Card, ErrorState, formatTrackLabel, Info, Loading, Metric, StatusPill } from "@/components/recovery/recovery-shared";
import { useLocale } from "@/lib/i18n/locale-context";
import { formatAmount, formatDate } from "@/lib/format";
import type { AccountCreanceItem } from "@/types/account";

export function AccountRecoveryPage() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const query = useQuery({ queryKey: ["account", id], queryFn: () => getAccount(id), enabled: Boolean(id) });
  const clientQuery = useQuery({ queryKey: ["client", query.data?.client.id], queryFn: () => getClient(query.data!.client.id), enabled: Boolean(query.data?.client.id) });
  const assignmentSummaryQuery = useQuery({ queryKey: ["creances", "assignment-summary"], queryFn: getCreanceAssignmentSummary });

  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;

  const account = query.data;
  const client = clientQuery.data;
  const assignedName = (userId: string | null) => assignmentSummaryQuery.data?.find((entry) => entry.userId === userId)?.username ?? t("recovery.unassignedAgent");
  const openItem = (item: AccountCreanceItem) => router.push(`/creances/${item.id}`);
  const headers = [t("recovery.file"), t("recovery.amount"), t("recovery.status"), t("recovery.assigned"), t("recovery.relance")];

  return (
    <div className="space-y-5">
      <div className="text-sm text-muted-foreground"><Link href="/clients" className="text-red-600 hover:underline">{t("recovery.clients")}</Link><span className="mx-2">›</span><Link href={`/clients/${account.client.id}`} className="text-red-600 hover:underline">{account.client.displayName}</Link><span className="mx-2">›</span>{account.custcode}</div>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-lg bg-red-600 font-bold text-white">A</span><div><h1 className="text-2xl font-bold">{t("recovery.accountTitle", { custcode: account.custcode })}</h1></div></div>
        <div className="flex flex-wrap gap-3">
          <Metric label={t("recovery.totalDue")} value={formatAmount(account.computedTotal)} accent hint={t("recovery.totalDueHint")} />
          <Metric label={t("recovery.confirmedPayments")} value={formatAmount(account.confirmedPaymentTotal)} hint={t("recovery.paidAmountActiveHint")} />
          <Metric label={t("recovery.remainingAmount")} value={formatAmount(account.remainingAmount)} hint={t("recovery.remainingAmountActiveHint")} />
          <Metric label={t("recovery.receivables")} value={String(account.creanceCount)} />
        </div>
      </div>
      <Card><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"><Info label={t("recovery.custcode")} value={account.custcode} /><Info label={t("recovery.wilaya")} value={client?.wilaya ?? "—"} /><Info label={t("recovery.contact")} value={client?.contactName ?? "—"} /><Info label={t("recovery.createdOn")} value={formatDate(account.createdAt)} /></div></Card>
      <Card className="overflow-hidden p-0">
        <div className="border-b px-5 py-4 text-lg font-semibold">{t("recovery.accountReceivables")} <span className="ms-2 text-sm font-normal text-muted-foreground">{account.creances.length}</span></div>
        <Table><TableHeader className="bg-muted/45"><TableRow className="hover:bg-transparent">{headers.map((label) => <TableHead key={label} className="px-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{account.creances.map((item) => { const agent = assignedName(item.assignedUserId); const hasRelancePosition = Boolean(item.recoveryProcessVersionId) && Number.isInteger(item.relanceStepIndex); return <TableRow key={item.id} role="button" tabIndex={0} aria-label={`Open receivable ${item.reference ?? item.cardNum ?? "—"} — ${formatAmount(item.amount)}`} className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2" onClick={() => openItem(item)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openItem(item); } }}>
            <TableCell className="px-5 font-mono font-semibold text-foreground">{item.reference ?? item.cardNum ?? "—"}</TableCell><TableCell className="px-5 font-mono font-bold tabular-nums">{formatAmount(item.amount)}</TableCell><TableCell className="px-5"><StatusPill status={item.status} /></TableCell><TableCell className="px-5"><span className="inline-flex items-center gap-2"><span className="flex size-7 items-center justify-center rounded-full bg-muted text-[10px] font-bold">{agent.slice(0, 2).toUpperCase()}</span>{agent}</span></TableCell><TableCell className="px-5"><span className="inline-flex items-center gap-2">{hasRelancePosition && <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-red-600" style={{ width: `${Math.min(100, (item.relanceStepIndex + 1) * 20)}%` }} /></span>}<span className="text-xs text-muted-foreground">{hasRelancePosition ? `${formatTrackLabel(item.relanceTrackId)} · ${item.relanceStepIndex + 1}` : "—"}</span></span></TableCell>
          </TableRow>; })}</TableBody></Table>
      </Card>
      <section className="space-y-3"><h2 className="text-lg font-semibold">{t("recovery.paymentHistory")}</h2><AccountPayments accountId={account.id} /></section>
      <BillingReferences account={account} />
    </div>
  );
}
