"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ClientsToolbar } from "@/components/clients/clients-toolbar";
import { ClientsTable } from "@/components/clients/clients-table";
import { CLIENT_COLUMN_META, DEFAULT_HIDDEN_COLUMNS } from "@/components/clients/columns";
import { useColumnPrefs } from "@/hooks/use-column-prefs";
import { useClientsByIds } from "@/hooks/use-clients-by-ids";
import { useLocalStorageBoolean } from "@/hooks/use-local-storage-boolean";
import { useSession } from "@/lib/auth/session-context";
import { listCreances } from "@/lib/api/creances";
import { applyFilters, DEFAULT_FILTERS, type ClientsFilters } from "@/lib/clients-filters";
import { downloadCsv } from "@/lib/csv-export";
import { formatAmount } from "@/lib/format";
import { resolveNamePair } from "@/lib/client-name";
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
  const { prefs, setColumnOrder, setColumnVisibility } = useColumnPrefs(user!.username, "clients", {
    columnOrder: defaultOrder,
    columnVisibility: defaultVisibility,
  });

  const creancesQuery = useQuery({
    queryKey: ["creances", { page, limit: PAGE_SIZE }],
    queryFn: () => listCreances({ page, limit: PAGE_SIZE }),
  });

  const creances = creancesQuery.data?.items ?? [];
  const clientIds = creances.map((c) => c.clientId);
  const clientsById = useClientsByIds(clientIds);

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

  const pagination = creancesQuery.data?.pagination;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Client Details</h1>
        <p className="text-sm text-muted-foreground">Bad-payer accounts and their créances.</p>
      </div>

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

      {creancesQuery.isError && (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load accounts</AlertTitle>
          <AlertDescription>
            {creancesQuery.error instanceof ApiError
              ? creancesQuery.error.message
              : "Something went wrong. Please try again."}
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

      {!creancesQuery.isLoading && !creancesQuery.isError && (
        <>
          <ClientsTable rows={filteredRows} colorsEnabled={colorsEnabled} prefs={prefs} setColumnOrder={setColumnOrder} />

          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>
              Showing {filteredRows.length} of {pagination?.total ?? 0} record(s)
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
