"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronRight, DollarSign, FileText, Filter, MapPin, Search } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ImportExcelDialog } from "@/components/clients/import-excel-dialog";
import { listClients } from "@/lib/api/clients";
import { resolveNamePair } from "@/lib/client-name";
import { formatAmount, formatDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/locale-context";
import { ApiError } from "@/types/api";
import { useTablePageSize } from "@/hooks/use-table-page-size";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";

const pillTrigger = "h-9 rounded-full border bg-background px-3.5 shadow-none";
const CLIENTS_SCROLL_KEY = "recovo:clients-scroll-position";

export default function ClientsPage() {
  const { t } = useLocale();
  const pageRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [wilaya, setWilaya] = useState("");
  const [type, setType] = useState<"" | "INDIVIDUAL" | "ORGANIZATION">("");
  const [unpaid, setUnpaid] = useState<"" | "HAS" | "NONE">("");
  const [minDebt, setMinDebt] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("clients", 100);
  const clientsQuery = useQuery({
    queryKey: ["clients", { page, limit: pageSize, sortBy: "computedTotal", order: "desc" }],
    queryFn: () => listClients({ page, limit: pageSize, sortBy: "computedTotal", order: "desc" }),
  });

  const clients = useMemo(() => clientsQuery.data?.items ?? [], [clientsQuery.data?.items]);
  const rows = useMemo(() => {
    const search = query.trim().toLowerCase();
    return clients.filter((client) => {
      const [name, secondaryName] = resolveNamePair(client);
      const matchesSearch = !search || [name, secondaryName, client.wilaya, client.registryNumber]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(search);
      const matchesWilaya = !wilaya || client.wilaya === wilaya;
      const matchesType = !type || client.type === type;
      const matchesUnpaid = !unpaid || (unpaid === "HAS" ? client.creanceCount > 0 : client.creanceCount === 0);
      const matchesDebt = minDebt === null || Number(client.computedTotal) >= minDebt;
      return matchesSearch && matchesWilaya && matchesType && matchesUnpaid && matchesDebt;
    });
  }, [clients, minDebt, query, type, unpaid, wilaya]);
  const activeFilterCount = [wilaya, type, unpaid, minDebt !== null, query.trim()].filter(Boolean).length;
  const clearFilters = () => { setQuery(""); setWilaya(""); setType(""); setUnpaid(""); setMinDebt(null); setPage(1); };
  const totalClients = clientsQuery.data?.pagination.total ?? clients.length;

  useEffect(() => {
    if (!clientsQuery.data) return;
    const savedState = sessionStorage.getItem(CLIENTS_SCROLL_KEY);
    if (savedState === null) return;
    const parsedState = JSON.parse(savedState) as { clientId?: string; rowOffset?: number; scrollTop?: number } | number;
    const clientId = typeof parsedState === "object" ? parsedState.clientId : undefined;
    const rowOffset = typeof parsedState === "object" ? parsedState.rowOffset : undefined;
    const scrollTop = typeof parsedState === "object" ? parsedState.scrollTop ?? 0 : parsedState;
    const restorePosition = () => {
      const page = pageRef.current;
      const scrollContainer = page?.closest("main");
      const row = clientId ? page?.querySelector<HTMLElement>(`[data-client-id="${clientId}"]`) : null;
      if (!scrollContainer) return;
      if (row && rowOffset !== undefined) {
        const currentOffset = row.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top;
        scrollContainer.scrollTop += currentOffset - rowOffset;
      } else {
        scrollContainer.scrollTop = scrollTop;
      }
      sessionStorage.removeItem(CLIENTS_SCROLL_KEY);
    };
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(restorePosition);
    });
    const settledRestore = window.setTimeout(restorePosition, 150);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(settledRestore); };
  }, [clientsQuery.data]);

  const rememberScrollPosition = (clientId: string) => {
    const scrollContainer = pageRef.current?.closest("main");
    const row = pageRef.current?.querySelector<HTMLElement>(`[data-client-id="${clientId}"]`);
    if (scrollContainer && row) sessionStorage.setItem(CLIENTS_SCROLL_KEY, JSON.stringify({
      clientId,
      rowOffset: row.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top,
      scrollTop: scrollContainer.scrollTop,
    }));
  };

  return (
    <div ref={pageRef} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("clients.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("clients.summary", { count: totalClients, total: "" })}
          </p>
        </div>
        <ImportExcelDialog />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3"><label className="relative block w-72">
          <Search className="absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-red-600" />
          <Input
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(1); }}
            placeholder={t("clients.searchPlaceholder")}
            className="h-9 rounded-full border bg-background ps-9 focus-visible:border-red-500 focus-visible:ring-red-500/15"
          />
        </label><div className="flex items-center gap-3"><Button variant="outline" onClick={clearFilters} className="h-9 gap-2 rounded-full"><Filter className="size-4" />{t("clients.allClients")}{activeFilterCount > 0 && <span className="flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-semibold text-white">{activeFilterCount}</span>}</Button><span className="text-sm text-muted-foreground">{t("clients.results", { count: rows.length })}</span></div></div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={wilaya || "ALL"} onValueChange={(value) => setWilaya(value === "ALL" ? "" : value)}><SelectTrigger className={pillTrigger}><span className="flex items-center gap-1.5"><MapPin className="size-4 text-muted-foreground" /><span className="text-muted-foreground">{t("clients.wilayaLabel")}:</span><span className="font-semibold">{wilaya || t("clients.allWilayas")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("clients.allWilayas")}</SelectItem>{ALGERIA_WILAYAS.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
          <Select value={type || "ALL"} onValueChange={(value) => setType(value === "ALL" ? "" : value as typeof type)}><SelectTrigger className={pillTrigger}><span className="flex items-center gap-1.5"><Building2 className="size-4 text-muted-foreground" /><span className="text-muted-foreground">{t("clients.typeLabel")}:</span><span className="font-semibold">{type === "INDIVIDUAL" ? t("clients.individual") : type === "ORGANIZATION" ? t("clients.organization") : t("clients.allTypes")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("clients.allTypes")}</SelectItem><SelectItem value="INDIVIDUAL">{t("clients.individual")}</SelectItem><SelectItem value="ORGANIZATION">{t("clients.organization")}</SelectItem></SelectContent></Select>
          <Select value={unpaid || "ALL"} onValueChange={(value) => setUnpaid(value === "ALL" ? "" : value as typeof unpaid)}><SelectTrigger className={pillTrigger}><span className="flex items-center gap-1.5"><FileText className="size-4 text-muted-foreground" /><span className="text-muted-foreground">{t("clients.unpaidLabel")}:</span><span className="font-semibold">{unpaid === "HAS" ? t("clients.hasUnpaidShort") : unpaid === "NONE" ? t("clients.noUnpaidShort") : t("clients.allStatus")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("clients.allStatus")}</SelectItem><SelectItem value="HAS">{t("clients.hasUnpaid")}</SelectItem><SelectItem value="NONE">{t("clients.noUnpaid")}</SelectItem></SelectContent></Select>
          <Select value={minDebt === null ? "ALL" : String(minDebt)} onValueChange={(value) => setMinDebt(value === "ALL" ? null : Number(value))}><SelectTrigger className={pillTrigger}><span className="flex items-center gap-1.5"><DollarSign className="size-4 text-muted-foreground" /><span className="text-muted-foreground">{t("clients.minDebtLabel")}:</span><span className="font-semibold">{minDebt === null ? t("clients.allAmounts") : `≥ ${minDebt.toLocaleString("en-US")} DZD`}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("clients.allAmounts")}</SelectItem><SelectItem value="100000">≥ 100,000 DZD</SelectItem><SelectItem value="500000">≥ 500,000 DZD</SelectItem><SelectItem value="1000000">≥ 1,000,000 DZD</SelectItem></SelectContent></Select>
        </div>
      </div>

      {clientsQuery.isError && (
        <Alert variant="destructive">
          <AlertTitle>{t("clients.loadErrorTitle")}</AlertTitle>
          <AlertDescription>
            {clientsQuery.error instanceof ApiError ? clientsQuery.error.message : t("auth.genericError")}
          </AlertDescription>
        </Alert>
      )}

      {clientsQuery.isLoading ? (
        <div className="space-y-2">{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-16 w-full" />)}</div>
      ) : (
        <section className="overflow-hidden rounded-xl border bg-card shadow-sm shadow-slate-950/[0.02]">
          <div className="grid grid-cols-[minmax(280px,1fr)_110px_160px_130px_130px_24px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span>{t("clients.title")}</span><span>{t("recovery.accounts")}</span><span>{t("clients.totalOwed")} ↓</span><span>{t("clients.wilayaLabel")}</span><span>{t("clients.since")}</span><span />
          </div>
          {rows.length === 0 && <div className="p-12 text-center text-sm text-muted-foreground">{t("clients.noMatch")}</div>}
          {rows.map((client) => {
            const [name, secondaryName] = resolveNamePair(client);
            const displayName = [name, secondaryName === "—" ? "" : secondaryName].filter(Boolean).join(" ");
            return (
              <Link key={client.id} data-client-id={client.id} href={`/clients/${client.id}`} onClick={() => rememberScrollPosition(client.id)} className="grid grid-cols-[minmax(280px,1fr)_110px_160px_130px_130px_24px] items-center gap-3 border-b px-4 py-3.5 transition last:border-0 hover:bg-red-50/50 dark:hover:bg-red-950/10">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-600 font-bold text-white">{displayName.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0"><div className="truncate text-sm font-semibold">{displayName}</div><div className="truncate font-mono text-[11px] text-muted-foreground">{client.id.slice(0, 12)}… · {client.type === "ORGANIZATION" ? t("clients.organization") : t("clients.individual")}</div></div>
                </div>
                <span className="w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{client.accountCount}</span>
                <span className="font-mono text-sm font-semibold">{formatAmount(client.computedTotal)}</span>
                <span className="text-sm text-muted-foreground">{client.wilaya ?? "—"}</span>
                <span className="text-sm text-muted-foreground">{formatDate(client.createdAt)}</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            );
          })}
        </section>
      )}
      {clientsQuery.data && clientsQuery.data.pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {t("common.pageSize")}
            <Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value)); setPage(1); }}>
              <SelectTrigger aria-label={t("common.pageSize")} className="h-8 w-24 rounded-full border bg-background px-3 font-semibold text-foreground shadow-none"><span>{pageSize}</span></SelectTrigger>
              <SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0">{[10, 20, 50, 100].map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">{t("clients.page", { page: clientsQuery.data.pagination.page, totalPages: clientsQuery.data.pagination.totalPages })}</span>
            <Button variant="outline" size="sm" disabled={!clientsQuery.data.pagination.hasPrevious || clientsQuery.isFetching} onClick={() => setPage((current) => Math.max(1, current - 1))}>{t("clients.previous")}</Button>
            <Button variant="outline" size="sm" disabled={!clientsQuery.data.pagination.hasNext || clientsQuery.isFetching} onClick={() => setPage((current) => current + 1)}>{t("clients.next")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
