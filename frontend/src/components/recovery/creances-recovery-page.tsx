"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, DollarSign, Download, FileText, Filter, Flag, ListChecks, MapPin, Search, TriangleAlert, UserRound } from "lucide-react";
import { bulkAssignCreances, exportCreances, getCreanceAssignmentSummary, listCreances, type CreanceExportFormat } from "@/lib/api/creances";
import { listAllUsers } from "@/lib/api/users";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Card, ErrorState, PaginationControls, pillTrigger, StatusPill } from "@/components/recovery/recovery-shared";
import { Skeleton } from "@/components/ui/skeleton";
import { CreanceRowActions } from "@/components/recovery/creance-workflow";
import { EmptyState } from "@/components/ui/empty-state";
import { useLocale } from "@/lib/i18n/locale-context";
import { useSession } from "@/lib/auth/session-context";
import { cn } from "@/lib/utils";
import { UserRole } from "@/types/user";
import { formatAmount } from "@/lib/format";
import { useTablePageSize } from "@/hooks/use-table-page-size";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";
import { toast } from "sonner";
import type { CreanceFull, CreanceStatus } from "@/types/creance";

const CREANCES_SCROLL_KEY = "recovo:creances-scroll-position";

export function CreancesRecoveryPage() {
  const { t } = useLocale();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const pageRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<CreanceStatus | "ALL">("ALL");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [unassigned, setUnassigned] = useState(false);
  const [assignmentScope, setAssignmentScope] = useState<"all" | "all-assigned">("all-assigned");
  const [wilaya, setWilaya] = useState("");
  const [clientType, setClientType] = useState<"" | "INDIVIDUAL" | "ORGANIZATION">("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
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
    assignmentScope: !unassigned && !assignedUserId ? assignmentScope : undefined,
    unassigned: unassigned || undefined,
    wilaya: wilaya.trim() || undefined,
    type: clientType || undefined,
    minAmount: minAmount ? (Number(minAmount) as 100000 | 200000 | 500000 | 1000000) : undefined,
    maxAmount: maxAmount ? (Number(maxAmount) as 100000 | 200000 | 500000 | 1000000) : undefined,
    atFinalStep: atFinalStep || undefined,
    search: search.trim() || undefined,
  };

  const query = useQuery({ queryKey: ["creances", queryParams], queryFn: () => listCreances(queryParams) });
  const usersQuery = useQuery({ queryKey: ["users", "all"], queryFn: listAllUsers, enabled: user?.role === UserRole.ADMIN });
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
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settledRestore);
    };
  }, [query.data]);

  const rememberScrollPosition = (creanceId: string) => {
    const scrollContainer = pageRef.current?.closest("main");
    const row = pageRef.current?.querySelector<HTMLElement>(`[data-creance-id="${creanceId}"]`);
    if (scrollContainer && row) {
      sessionStorage.setItem(
        CREANCES_SCROLL_KEY,
        JSON.stringify({
          creanceId,
          rowOffset: row.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top,
          scrollTop: scrollContainer.scrollTop,
        }),
      );
    }
  };

  const errorMessage = query.error instanceof Error ? query.error.message : "";
  const isFinalStepOracleError = atFinalStep && errorMessage.includes("RELANCESTEPINDEX") && errorMessage.includes("ORA-00904");

  const activeFilterCount = [search.trim(), status !== "ALL", assignedUserId, unassigned, assignmentScope === "all", wilaya.trim(), clientType, minAmount, maxAmount, atFinalStep].filter(Boolean).length;
  const clearFilters = () => {
    setSearch("");
    setStatus("ALL");
    setAssignedUserId("");
    setUnassigned(false);
    setAssignmentScope("all-assigned");
    setWilaya("");
    setClientType("");
    setMinAmount("");
    setMaxAmount("");
    setAtFinalStep(false);
    setPage(1);
  };

  const canBulkAssign = user?.role === UserRole.ADMIN;
  const selectionEnabled = canBulkAssign && selectionMode;
  const availableAgents =
    user?.role === UserRole.ADMIN
      ? (usersQuery.data?.filter((entry) => entry.isActive).map((entry) => ({ id: entry.id, username: entry.username })) ?? [])
      : (assignmentSummaryQuery.data?.filter((entry) => entry.userId && entry.username).map((entry) => ({ id: entry.userId!, username: entry.username! })) ?? []);
  const agentOptions = [
    ...(user && !availableAgents.some((entry) => entry.id === user.id) ? [{ id: user.id, username: user.username }] : []),
    ...availableAgents,
  ].map((entry) => ({ ...entry, label: entry.id === user?.id ? t("recovery.myWork") : entry.username }));
  const selectedAgentName = agentOptions.find((entry) => entry.id === assignedUserId)?.label;
  const agentsLoading = user?.role === UserRole.ADMIN ? usersQuery.isLoading : assignmentSummaryQuery.isLoading;
  const visibleIds = rows.map((item) => item.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleSelection = (id: string) =>
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : current.length < 100 ? [...current, id] : current,
    );
  const toggleAllVisible = () =>
    setSelectedIds((current) =>
      allVisibleSelected ? current.filter((id) => !visibleIds.includes(id)) : Array.from(new Set([...current, ...visibleIds])).slice(0, 100),
    );

  const submitBulkAssignment = async () => {
    if (!selectedIds.length || !targetUserId.trim()) return;
    setAssigning(true);
    try {
      const result = await bulkAssignCreances(selectedIds, targetUserId.trim());
      setSelectedIds([]);
      setTargetUserId("");
      setBulkDialogOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["creances"] }),
        queryClient.invalidateQueries({ queryKey: ["creance"] }),
        queryClient.invalidateQueries({ queryKey: ["clients"] }),
        queryClient.invalidateQueries({ queryKey: ["client"] }),
        queryClient.invalidateQueries({ queryKey: ["account"] }),
        queryClient.invalidateQueries({ queryKey: ["creances", "assignment-summary"] }),
      ]);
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
      void _page;
      void _limit;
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

  const gridCols = selectionEnabled
    ? "grid-cols-[32px_repeat(5,minmax(140px,1fr))_48px]"
    : "grid-cols-[repeat(5,minmax(140px,1fr))_48px]";

  return (
    <div ref={pageRef} className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t("recovery.receivables")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("recovery.receivablesSummary", { count: query.data?.pagination.total ?? 0 })}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" disabled={exporting !== null}>
              <Download className="size-4" />
              {exporting ? t("recovery.exporting") : t("recovery.export")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void downloadExport("csv")}>{t("recovery.exportCsv")}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void downloadExport("xlsx")}>{t("recovery.exportXlsx")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="relative block w-72">
            <Search className="absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-red-600" />
            <Input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder={t("recovery.searchReceivables")}
              className="h-9 rounded-full border bg-background ps-9 focus-visible:border-red-500 focus-visible:ring-red-500/15"
            />
          </label>
          <Button type="button" variant="outline" onClick={clearFilters} className="h-9 gap-2 rounded-full">
            <Filter className="size-4" />
            {t("recovery.clearFilters")}
            {activeFilterCount > 0 && (
              <span className="flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-semibold text-white">
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={wilaya || "ALL"} onValueChange={(value) => { setWilaya(value === "ALL" ? "" : value); setPage(1); }}>
              <SelectTrigger aria-label={t("recovery.filterWilaya")} className={cn(pillTrigger, "w-56")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <MapPin className="size-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-muted-foreground">{t("recovery.wilaya")}:</span>
                  <span className="truncate font-semibold">{wilaya || t("clients.allWilayas")}</span>
                </span>
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ALL">{t("clients.allWilayas")}</SelectItem>
                {ALGERIA_WILAYAS.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={clientType || "ALL"} onValueChange={(value) => { setClientType(value === "ALL" ? "" : value as typeof clientType); setPage(1); }}>
              <SelectTrigger aria-label={t("recovery.filterType")} className={cn(pillTrigger, "w-52")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <Building2 className="size-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-muted-foreground">{t("recovery.type")}:</span>
                  <span className="truncate font-semibold">
                    {clientType === "ORGANIZATION" ? t("recovery.organization") : clientType === "INDIVIDUAL" ? t("recovery.individual") : t("recovery.allTypes")}
                  </span>
                </span>
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ALL">{t("recovery.allTypes")}</SelectItem>
                <SelectItem value="ORGANIZATION">{t("recovery.organization")}</SelectItem>
                <SelectItem value="INDIVIDUAL">{t("recovery.individual")}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={unassigned ? "UNASSIGNED" : assignedUserId || (assignmentScope === "all" ? "ALL" : "ASSIGNED")} disabled={agentsLoading} onValueChange={(value) => { setUnassigned(value === "UNASSIGNED"); setAssignedUserId(value === "ALL" || value === "ASSIGNED" || value === "UNASSIGNED" ? "" : value); setAssignmentScope(value === "ALL" ? "all" : "all-assigned"); setPage(1); }}>
              <SelectTrigger aria-label={t("recovery.filterAgent")} className={cn(pillTrigger, "w-52")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <UserRound className="size-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-muted-foreground">{t("common.agent")}:</span>
                  <span className="truncate font-semibold">{unassigned ? t("common.unassigned") : assignedUserId ? selectedAgentName : assignmentScope === "all" ? t("common.all") : t("common.allAgents")}</span>
                </span>
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ALL">{t("common.all")}</SelectItem>
                <SelectItem value="ASSIGNED">{t("common.allAgents")}</SelectItem>
                {agentOptions.map((entry) => <SelectItem key={entry.id} value={entry.id}>{entry.label}</SelectItem>)}
                <SelectItem value="UNASSIGNED">{t("common.unassigned")}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={minAmount || "ALL"} onValueChange={(value) => { setMinAmount(value === "ALL" ? "" : value); setPage(1); }}>
              <SelectTrigger aria-label={t("common.minAmount")} className={cn(pillTrigger, "w-60")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <DollarSign className="size-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-muted-foreground">{t("common.minAmount")}:</span>
                  <span className="truncate font-semibold">{minAmount ? `≥ ${formatAmount(minAmount)}` : t("clients.allAmounts")}</span>
                </span>
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ALL">{t("clients.allAmounts")}</SelectItem>
                <SelectItem value="100000">≥ {formatAmount("100000")}</SelectItem>
                <SelectItem value="200000">≥ {formatAmount("200000")}</SelectItem>
                <SelectItem value="500000">≥ {formatAmount("500000")}</SelectItem>
                <SelectItem value="1000000">≥ {formatAmount("1000000")}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={maxAmount || "ALL"} onValueChange={(value) => { setMaxAmount(value === "ALL" ? "" : value); setPage(1); }}>
              <SelectTrigger aria-label={t("common.maxAmount")} className={cn(pillTrigger, "w-60")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <DollarSign className="size-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-muted-foreground">{t("common.maxAmount")}:</span>
                  <span className="truncate font-semibold">{maxAmount ? `≤ ${formatAmount(maxAmount)}` : t("clients.allAmounts")}</span>
                </span>
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ALL">{t("clients.allAmounts")}</SelectItem>
                <SelectItem value="100000">≤ {formatAmount("100000")}</SelectItem>
                <SelectItem value="200000">≤ {formatAmount("200000")}</SelectItem>
                <SelectItem value="500000">≤ {formatAmount("500000")}</SelectItem>
                <SelectItem value="1000000">≤ {formatAmount("1000000")}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(value) => { setStatus(value as CreanceStatus | "ALL"); setPage(1); }}>
              <SelectTrigger aria-label={t("recovery.filterStatus")} className={cn(pillTrigger, "w-56")}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-muted-foreground">{t("recovery.status")}:</span>
                  <span className="truncate font-semibold">{status === "ALL" ? t("common.allStatuses") : t(`status.${status}`)}</span>
                </span>
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ALL">{t("common.allStatuses")}</SelectItem>
                {(["PENDING", "IN_PROGRESS", "PROMISED", "PAID", "DISPUTED", "LEGAL", "UNRECOVERED", "WRITTEN_OFF"] as CreanceStatus[]).map((value) => (
                  <SelectItem key={value} value={value}>{t(`status.${value}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <button
              onClick={() => { setAtFinalStep((value) => !value); setPage(1); }}
              className={cn(pillTrigger, "inline-flex w-56 items-center justify-center gap-1.5 text-sm font-medium", atFinalStep && "border-red-600 bg-red-600 text-white")}
            >
              <Flag className={cn("size-4", !atFinalStep && "text-muted-foreground")} />
              {t("recovery.finalStepOnly")}
            </button>
          </div>
        </div>
      </div>

      {canBulkAssign && (
        <div className="flex justify-start">
          <Button variant={selectionMode ? "default" : "outline"} onClick={() => { setSelectionMode((value) => !value); setSelectedIds([]); }}>
            <ListChecks className="size-4" />
            {selectionMode ? t("recovery.exitSelectionMode") : t("recovery.selectionMode")}
          </Button>
        </div>
      )}

      {selectionEnabled && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 dark:border-red-950 dark:bg-red-950/20">
          <span className="text-sm font-semibold">{t("recovery.selectedCount", { count: selectedIds.length })}</span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>{t("recovery.clearSelection")}</Button>
            <Button size="sm" onClick={() => setBulkDialogOpen(true)}>
              <UserRound className="size-4" />
              {t("recovery.assignSelected")}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={bulkDialogOpen} onOpenChange={setBulkDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("recovery.bulkAssignTitle")}</DialogTitle>
            <DialogDescription>{t("recovery.bulkAssignDescription", { count: selectedIds.length })}</DialogDescription>
          </DialogHeader>
          <div>
            <div className="mb-2 text-sm font-semibold">{t("recovery.activeUsers")}</div>
            {usersQuery.isLoading && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("common.loading")}</div>}
            {usersQuery.isError && <div className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{t("recovery.usersLoadFailed")}</div>}
            <div className="max-h-72 space-y-2 overflow-y-auto pe-1">
              {usersQuery.data?.filter((entry) => entry.isActive).map((entry) => (
                <button
                  type="button"
                  key={entry.id}
                  onClick={() => setTargetUserId(entry.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg border p-3 text-start transition",
                    targetUserId === entry.id ? "border-red-600 bg-red-50 ring-2 ring-red-600/15 dark:bg-red-950/30" : "hover:border-red-300 hover:bg-muted/50",
                  )}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-600 font-semibold text-white">
                    {entry.username.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{entry.username}</span>
                    <span className="block text-xs text-muted-foreground">{t(`roles.${entry.role}`)}</span>
                  </span>
                  <span className={cn("size-4 rounded-full border-2", targetUserId === entry.id ? "border-red-600 bg-red-600 ring-2 ring-white" : "border-muted-foreground/40")} />
                </button>
              ))}
            </div>
            {usersQuery.data && usersQuery.data.filter((entry) => entry.isActive).length === 0 && (
              <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("recovery.noActiveUsers")}</div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkDialogOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={() => void submitBulkAssignment()} disabled={!targetUserId || assigning}>
              {assigning ? t("recovery.assigning") : t("recovery.assignSelected")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!query.data && !query.isLoading && (
        isFinalStepOracleError ? (
          <Card className="border-red-300 bg-red-50/60 dark:border-red-900 dark:bg-red-950/20">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                <TriangleAlert className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold text-red-800 dark:text-red-200">{t("backendDiagnostics.finalStepTitle")}</h2>
                <p className="mt-1 text-sm text-red-700 dark:text-red-300">{t("backendDiagnostics.finalStepDescription")}</p>
                <code className="mt-4 block overflow-x-auto rounded-lg border border-red-200 bg-background p-3 text-xs text-red-700 dark:border-red-900 dark:text-red-300">
                  ORA-00904: &quot;CREANCE&quot;.&quot;RELANCESTEPINDEX&quot;: invalid identifier
                </code>
                <div className="mt-4 rounded-lg border bg-background p-4 text-sm">
                  <div className="font-semibold">{t("backendDiagnostics.backendTeam")}</div>
                  <p className="mt-1 text-muted-foreground">{t("backendDiagnostics.finalStepFix")}</p>
                  <code className="mt-2 block rounded bg-muted px-2.5 py-2 text-xs">&quot;creance&quot;.&quot;relanceStepIndex&quot;</code>
                </div>
                <Button variant="outline" className="mt-4" onClick={() => { setAtFinalStep(false); setPage(1); }}>
                  {t("backendDiagnostics.showAll")}
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <ErrorState message={errorMessage || undefined} />
        )
      )}

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <div className={cn("grid gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground", gridCols)}>
            {selectionEnabled && (
              <span>
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleAllVisible}
                  aria-label={t("recovery.selectAllPage")}
                  className="size-4 accent-red-600"
                />
              </span>
            )}
            <span>{t("recovery.client")}</span>
            <span>{t("recovery.account")}</span>
            <span className="text-end">{t("recovery.amount")}</span>
            <span>{t("recovery.status")}</span>
            <span>{t("recovery.journey")}</span>
            <span />
            <span />
          </div>
          {query.isLoading && <div className="space-y-2 px-4 py-4">{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div>}
          {!query.isLoading && rows.length === 0 && <EmptyState icon={FileText} className="py-10" title={t("recovery.noFilterMatch")} />}
          {!query.isLoading && rows.map((item: CreanceFull) => (
            <div key={item.id} data-creance-id={item.id} className={cn("grid items-center gap-3 border-b px-4 py-3.5 text-sm last:border-0 hover:bg-red-50/50 dark:hover:bg-red-950/10", gridCols)}>
              {selectionEnabled && (
                <span>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(item.id)}
                    onChange={() => toggleSelection(item.id)}
                    aria-label={t("recovery.selectReceivable", { reference: item.reference ?? item.cardNum ?? "—" })}
                    className="size-4 accent-red-600"
                  />
                </span>
              )}
              <Link href={`/creances/${item.id}`} onClick={() => rememberScrollPosition(item.id)} className="contents">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-red-600 text-xs font-bold text-white">
                    {(item.account.client.displayName?.trim().charAt(0) || "?").toUpperCase()}
                  </span>
                  <span className="truncate font-medium">{item.account.client.displayName ?? "—"}</span>
                </span>
                <span className="font-mono font-semibold text-foreground">{item.account.custcode ?? "—"}</span>
                <span className="text-end font-mono font-semibold tabular-nums">{formatAmount(item.amount)}</span>
                <StatusPill status={item.status} />
                <span className="text-xs font-semibold text-muted-foreground">{item.recoveryProcess?.name ?? "—"}</span>
              </Link>
              <div className="flex justify-end">
                <CreanceRowActions creance={item} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {query.data && (
        <PaginationControls
          page={page}
          pageSize={pageSize}
          totalPages={query.data.pagination.totalPages}
          hasPrevious={query.data.pagination.hasPrevious}
          hasNext={query.data.pagination.hasNext}
          onPageChange={setPage}
          onPageSizeChange={(value) => { setPageSize(value); setPage(1); }}
        />
      )}
    </div>
  );
}
