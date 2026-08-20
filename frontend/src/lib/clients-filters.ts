import type { ClientTableRow } from "@/types/clients-table";
import { resolveNamePair } from "@/lib/client-name";

export interface ClientsFilters {
  search: string;
  wilaya: string; // "" = all
  type: "" | "INDIVIDUAL" | "ORGANIZATION";
  unpaid: "" | "HAS" | "NONE";
  minDebt: number | null;
}

export const DEFAULT_FILTERS: ClientsFilters = {
  search: "",
  wilaya: "",
  type: "",
  unpaid: "",
  minDebt: null,
};

/**
 * Client-side filtering over the currently loaded page — the backend's GET /creances doesn't
 * support wilaya/type/min-debt filters (see backend/backend-suggestions.md), so this only ever
 * narrows what's already fetched, not the full dataset. The /clients page fetches the maximum
 * page size (100) specifically to make this more useful in the meantime.
 */
export const applyFilters = (rows: ClientTableRow[], filters: ClientsFilters): ClientTableRow[] => {
  const search = filters.search.trim().toLowerCase();

  return rows.filter(({ creance, client, account }) => {
    if (filters.wilaya && client?.wilaya !== filters.wilaya) return false;
    if (filters.type && client?.type !== filters.type) return false;
    if (filters.unpaid === "HAS" && creance.unpaidInvoiceCount <= 0) return false;
    if (filters.unpaid === "NONE" && creance.unpaidInvoiceCount > 0) return false;
    if (filters.minDebt !== null && Number(creance.amount) < filters.minDebt) return false;

    if (search) {
      const [nom, prenom] = resolveNamePair(client);
      const haystack = [account.custcode, nom, prenom, client.wilaya ?? ""].join(" ").toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
};
