import { useQueries } from "@tanstack/react-query";
import { getClient } from "@/lib/api/clients";
import type { ClientDetail } from "@/types/client";

/**
 * Backfills wilaya/address/type/registryNumber for a page of créances. The backend's GET
 * /creances only embeds a minimal {id, displayName} client ref, not the full client — see
 * backend/backend-suggestions.md #7's follow-up note recommending the API embed these fields
 * directly to avoid this N+1. Acceptable at page-size scale (<=100 unique clients); cached
 * aggressively since client identity fields change rarely.
 */
export const useClientsByIds = (clientIds: string[]): Record<string, ClientDetail | undefined> => {
  const uniqueIds = Array.from(new Set(clientIds));

  const results = useQueries({
    queries: uniqueIds.map((id) => ({
      queryKey: ["client", id],
      queryFn: () => getClient(id),
      staleTime: 5 * 60_000,
    })),
  });

  const byId: Record<string, ClientDetail | undefined> = {};
  uniqueIds.forEach((id, index) => {
    byId[id] = results[index]?.data;
  });
  return byId;
};
