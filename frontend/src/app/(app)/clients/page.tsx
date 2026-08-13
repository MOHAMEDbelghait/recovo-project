"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ClientsToolbar } from "@/components/clients/clients-toolbar";
import { ClientsTable } from "@/components/clients/clients-table";
import { CLIENT_COLUMN_META, DEFAULT_COLUMN_SIZES, DEFAULT_HIDDEN_COLUMNS } from "@/components/clients/columns";
import { useColumnPrefs } from "@/hooks/use-column-prefs";
import { useClientsByIds } from "@/hooks/use-clients-by-ids";
import { useLocalStorageBoolean } from "@/hooks/use-local-storage-boolean";
import { useSession } from "@/lib/auth/session-context";
import { listCreances } from "@/lib/api/creances";
import { applyFilters, DEFAULT_FILTERS, type ClientsFilters } from "@/lib/clients-filters";
import { downloadCsv } from "@/lib/csv-export";
import { formatAmount } from "@/lib/format";
import { resolveNamePair } from "@/lib/client-name";
import { MOCK_CLIENTS_BY_ID, MOCK_CREANCES } from "@/lib/mock-clients-data";
import { ApiError } from "@/types/api";
import type { ClientTableRow } from "@/types/clients-table";

const PAGE_SIZE = 100; // backend max — see lib/clients-filters.ts on why this matters for client-side filtering
const COLORS_KEY = "portal:clientsColorsEnabled";

export default function ClientsPage() {
  const { user } = useSession();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<ClientsFilters>(DEFAULT_FILTERS);
  const [colorsEnabled, setColorsEnabled] = useLocalStorageBoolean(COLORS_KEY, true);
  const toggleColors = () => setColorsEnabled(!colorsEnabled);

  const defaultOrder = useMemo(() => CLIENT_COLUMN_META.map((c) => c.id), []);
  const defaultVisibility = useMemo(
    () => Object.fromEntries(DEFAULT_HIDDEN_COLUMNS.map((id) => [id, false])),
    [],
  );
  const { prefs, setColumnOrder, setColumnVisibility, setColumnSizing } = useColumnPrefs(user!.username, "clients", {
    columnOrder: defaultOrder,
    columnVisibility: defaultVisibility,
    columnSizing: DEFAULT_COLUMN_SIZES,
  });

  const creancesQuery = useQuery({
    queryKey: ["creances", { page, limit: PAGE_SIZE }],
    queryFn: () => listCreances({ page, limit: PAGE_SIZE }),
  });

  // Dev-only fallback so the table is visible with no backend running at all (see
  // lib/mock-clients-data.ts). A reachable backend always wins — this only activates when the
  // real call has actually failed, and never in a production build.
  const isMockFallback = creancesQuery.isError && process.env.NODE_ENV !== "production";

  const creances = isMockFallback ? MOCK_CREANCES : (creancesQuery.data?.items ?? []);
  const clientIds = isMockFallback ? [] : creances.map((c) => c.clientId);
  const liveClientsById = useClientsByIds(clientIds);
  const clientsById = isMockFallback ? MOCK_CLIENTS_BY_ID : liveClientsById;

  const rows: ClientTableRow[] = creances.map((creance) => ({
    creance,
    client: clientsById[creance.clientId],
    custActiveDate: null,
    custDeactDate: null,
    birthdate: null,
    commercial: null,
    totFacture: null,
    totFactureDp: null,
    totFactureCo: null,
    nbreFacturePayer: null,
    totalGc: null,
    referencesBl: null,
    csGroup: null,
  }));

  const filteredRows = useMemo(() => applyFilters(rows, filters), [rows, filters]);

  const handleExport = () => {
    const visibleColumns = CLIENT_COLUMN_META.filter((c) => prefs.columnVisibility[c.id] !== false);
    const headers = visibleColumns.map((c) => c.label);
    const csvRows = filteredRows.map((row) => {
      const [nom, prenom] = resolveNamePair(row.client);
      const valueFor = (id: string): string => {
        switch (id) {
          case "custcode": return row.creance.custcode;
          case "nomCompte": return nom;
          case "prenomCompte": return prenom;
          case "wilaya": return row.client?.wilaya ?? "";
          case "adress": return row.client?.address ?? "";
          case "csType": return row.client?.type ?? "";
          case "cardNum": return row.creance.cardNum ?? "";
          case "numRegistre": return row.client?.registryNumber ?? "";
          case "totFactureIn": return formatAmount(row.creance.amount);
          case "nbreFactureImpayer": return String(row.creance.unpaidInvoiceCount);
          case "montantEng": return formatAmount(row.creance.engagedAmount);
          case "reasonBlacklist": return row.creance.blacklistReason ?? "None";
          case "status": return row.creance.status;
          default: return "—"; // backend-unavailable columns (see backend/backend-suggestions.md #7)
        }
      };
      return visibleColumns.map((c) => valueFor(c.id));
    });
    downloadCsv(`clients-export-${new Date().toISOString().slice(0, 10)}.csv`, headers, csvRows);
    toast.success(`Exported ${csvRows.length} row(s) from the current page.`);
  };

  const pagination = isMockFallback ? undefined : creancesQuery.data?.pagination;
  const totalRecords = isMockFallback ? MOCK_CREANCES.length : (pagination?.total ?? 0);

  return (
    <div className="space-y-4">
      <ClientsToolbar
        role={user?.role}
        filters={filters}
        onFiltersChange={setFilters}
        colorsEnabled={colorsEnabled}
        onColorsToggle={toggleColors}
        columnVisibility={prefs.columnVisibility}
        onColumnVisibilityChange={setColumnVisibility}
        onExport={handleExport}
      />

      {creancesQuery.isError && !isMockFallback && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load accounts</AlertTitle>
          <AlertDescription>
            {creancesQuery.error instanceof ApiError
              ? creancesQuery.error.message
              : "Something went wrong. Please try again."}
          </AlertDescription>
        </Alert>
      )}

      {isMockFallback && (
        <Alert>
          <AlertTitle>Showing demo data</AlertTitle>
          <AlertDescription>
            The backend isn&apos;t reachable ({creancesQuery.error instanceof ApiError ? creancesQuery.error.message : "network error"}) —
            these 5 rows are hardcoded sample data so the table is visible in a frontend-only dev
            run. The first 3 accounts share one Num_Registre and open the same organization. This
            never happens in a production build.
          </AlertDescription>
        </Alert>
      )}

      {creancesQuery.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}

      {!creancesQuery.isLoading && (!creancesQuery.isError || isMockFallback) && (
        <>
          <ClientsTable
            rows={filteredRows}
            colorsEnabled={colorsEnabled}
            prefs={prefs}
            setColumnOrder={setColumnOrder}
            setColumnSizing={setColumnSizing}
          />

          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>
              Showing {filteredRows.length} of {totalRecords} record(s)
              {filteredRows.length !== rows.length && ` (filtered from ${rows.length} on this page)`}
            </span>
            {pagination && pagination.totalPages > 1 && (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={!pagination.hasPrevious} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <Button variant="outline" size="sm" disabled={!pagination.hasNext} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
