import { apiClient, unwrapPaginated, unwrap } from "@/lib/api/client";
import { callPendingEndpoint } from "@/lib/api/pending-endpoints";
import type { ListQuery, Paginated } from "@/types/api";
import type { CreanceFull, CreanceStatus } from "@/types/creance";

export interface ListCreancesQuery extends ListQuery {
  sortBy?: "amount" | "lastSyncedAt" | "custcode" | "createdAt";
  status?: CreanceStatus;
  assignedUserId?: string;
  unassigned?: boolean;
}

export const listCreances = async (query: ListCreancesQuery = {}): Promise<Paginated<CreanceFull>> => {
  const response = await apiClient.get("/creances", {
    params: { ...query, unassigned: query.unassigned === undefined ? undefined : String(query.unassigned) },
  });
  return unwrapPaginated<CreanceFull>(response);
};

/**
 * PATCH /api/creances/:id does not exist on the backend yet (backend-suggestions.md #2) — this
 * call is expected to 404 until it's built. Callers should use PendingBackendError to show a
 * specific message rather than a generic failure toast.
 */
export interface UpdateCreanceInput {
  status?: CreanceStatus;
  blacklistReason?: string | null;
}

export const updateCreance = (id: string, input: UpdateCreanceInput): Promise<CreanceFull> =>
  callPendingEndpoint("EDIT_CREANCE", async () => {
    const response = await apiClient.patch(`/creances/${id}`, input);
    return unwrap<CreanceFull>(response);
  });
