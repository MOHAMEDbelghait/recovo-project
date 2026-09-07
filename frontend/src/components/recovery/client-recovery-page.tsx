"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Building2, FileText, Search } from "lucide-react";
import { getClient } from "@/lib/api/clients";
import { getCreanceAssignmentSummary } from "@/lib/api/creances";
import { useLocale } from "@/lib/i18n/locale-context";
import { resolveNamePair } from "@/lib/client-name";
import { formatAmount, formatDate } from "@/lib/format";
import { Card, ErrorState, Info, Loading, Metric, StatusPill, StatusPill as AccountStatusPill } from "@/components/recovery/recovery-shared";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CREANCE_STATUS, type CreanceStatus } from "@/types/creance";

export function ClientRecoveryPage() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [accountId, setAccountId] = useState("ALL");
  const [status, setStatus] = useState<CreanceStatus | "ALL">("ALL");
  const query = useQuery({ queryKey: ["client", id], queryFn: () => getClient(id), enabled: Boolean(id) });
  const assignmentSummaryQuery = useQuery({ queryKey: ["creances", "assignment-summary"], queryFn: getCreanceAssignmentSummary });

  const filteredCreances = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return (query.data?.creances ?? []).filter((creance) => {
      const reference = creance.reference ?? creance.cardNum ?? "";
      return (
        (accountId === "ALL" || creance.accountId === accountId) &&
        (status === "ALL" || creance.status === status) &&
        (!normalizedSearch || `${reference} ${creance.custcode ?? ""}`.toLocaleLowerCase().includes(normalizedSearch))
      );
    });
  }, [accountId, query.data?.creances, search, status]);

  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;

  const client = query.data;
  const [name, secondary] = resolveNamePair(client);
  const displayName = [name, secondary === "—" ? "" : secondary].filter(Boolean).join(" ");
  const clientType = client.type === "ORGANIZATION" ? t("recovery.organization") : t("recovery.individual");
  const assignedName = (assignedUserId: string | null) =>
    assignmentSummaryQuery.data?.find((entry) => entry.userId === assignedUserId)?.username ?? t("recovery.unassignedAgent");

  return (
    <div className="space-y-5">
      <div className="text-sm text-muted-foreground">
        <Link href="/clients" className="text-red-600 hover:underline">{t("recovery.clients")}</Link>
        <span className="mx-2">›</span>
        {displayName}
      </div>

      <div className="sticky -top-4 z-20 -mx-4 flex flex-wrap items-start justify-between gap-5 border-b bg-page-background px-4 py-2 before:absolute before:inset-x-0 before:-top-4 before:h-4 before:bg-page-background before:content-[''] sm:-mx-6 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-xl bg-red-600 text-lg font-bold text-white">{displayName.charAt(0)}</span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{displayName}</h1>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{clientType}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{client.contactName ?? "—"} · {client.wilaya ?? "—"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Metric label={t("recovery.totalDue")} value={formatAmount(client.computedTotal)} accent hint={t("recovery.totalDueHint")} />
          <Metric label={t("recovery.accounts")} value={String(client.accounts.length)} />
          <Metric label={t("recovery.receivables")} value={String(client.creances.length)} />
        </div>
      </div>

      <Card>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Info label={t("recovery.type")} value={clientType} />
          <Info label={t("recovery.contact")} value={client.contactName ?? "—"} />
          <Info label={t("recovery.wilaya")} value={client.wilaya ?? "—"} />
          <Info label={t("recovery.address")} value={client.address ?? "—"} />
          <Info label={t("recovery.registryFiscalId")} value={client.registryNumber ?? "—"} />
          <Info label={t("recovery.createdOn")} value={formatDate(client.createdAt)} />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b px-5 py-4 font-semibold">
          <Building2 className="size-5 text-red-600" />
          {t("recovery.accounts")}
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{client.accounts.length}</span>
        </div>
        <Table>
          <TableHeader className="bg-muted/45">
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("recovery.custcode")}</TableHead>
              <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("recovery.receivables")}</TableHead>
              <TableHead className="text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("recovery.totalDue")}</TableHead>
              <TableHead className="px-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("recovery.status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {client.accounts.map((account) => (
              <TableRow key={account.id}>
                <TableCell className="px-5 py-3.5"><Link href={`/accounts/${account.id}`} className="font-mono font-semibold text-foreground hover:underline">{account.custcode}</Link></TableCell>
                <TableCell className="tabular-nums">{account.creanceCount}</TableCell>
                <TableCell className="text-right font-mono font-bold tabular-nums">{formatAmount(account.total)}</TableCell>
                <TableCell className="px-5"><AccountStatusPill status={account.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <FileText className="size-5 text-red-600" />
            {t("recovery.allReceivables")}
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{filteredCreances.length}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("recovery.searchReferenceAccount")} className="h-8 pl-8" />
            </div>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger className="min-w-40"><SelectValue placeholder={t("recovery.allAccounts")} /></SelectTrigger>
              <SelectContent><SelectItem value="ALL">{t("recovery.allAccounts")}</SelectItem>{client.accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.custcode}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={status} onValueChange={(value) => setStatus(value as CreanceStatus | "ALL")}>
              <SelectTrigger className="min-w-32"><SelectValue placeholder={t("common.allStatuses")} /></SelectTrigger>
              <SelectContent><SelectItem value="ALL">{t("common.allStatuses")}</SelectItem>{CREANCE_STATUS.map((item) => <SelectItem key={item} value={item}>{t(`status.${item}`)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <Table>
          <TableHeader className="bg-muted/45"><TableRow className="hover:bg-transparent">
            {[t("recovery.account"), t("recovery.file"), t("recovery.amount"), t("recovery.status"), t("recovery.assigned"), t("recovery.dueDate")].map((label) => <TableHead key={label} className={label === t("recovery.amount") ? "text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground" : "text-xs font-semibold uppercase tracking-wide text-muted-foreground"}>{label}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>
            {filteredCreances.map((creance) => {
              const agent = assignedName(creance.assignedUserId);
              return <TableRow key={creance.id} className="cursor-pointer" tabIndex={0} onClick={() => router.push(`/creances/${creance.id}`)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); router.push(`/creances/${creance.id}`); } }}>
                <TableCell>
                  {creance.accountId ? (
                    <Link href={`/accounts/${creance.accountId}`} onClick={(event) => event.stopPropagation()} className="font-mono font-semibold text-foreground hover:underline">
                      {creance.custcode || "—"}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="font-mono font-semibold text-foreground">{creance.reference ?? creance.cardNum ?? "—"}</TableCell>
                <TableCell className="text-right font-mono font-bold tabular-nums">{formatAmount(creance.amount)}</TableCell>
                <TableCell><StatusPill status={creance.status} /></TableCell>
                <TableCell><span className="inline-flex items-center gap-2"><span className="flex size-7 items-center justify-center rounded-full bg-muted text-[10px] font-bold">{agent.slice(0, 2).toUpperCase()}</span><span className="max-w-36 truncate">{agent}</span></span></TableCell>
                <TableCell className="text-muted-foreground">—</TableCell>
              </TableRow>;
            })}
            {filteredCreances.length === 0 && <TableRow><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">{t("recovery.noReceivables")}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
