import { apiClient, unwrapPaginated, unwrap } from "@/lib/api/client";
import type { ListQuery, Paginated } from "@/types/api";
import type { CreanceDetail, CreanceFull, CreanceStatus, RelanceTrack, WriteOffReason } from "@/types/creance";

export interface ListCreancesQuery extends ListQuery {
  sortBy?: "amount" | "lastSyncedAt" | "custcode" | "createdAt";
  status?: CreanceStatus;
  assignedUserId?: string;
  assignmentScope?: "all" | "all-assigned";
  unassigned?: boolean;
  wilaya?: string;
  type?: "INDIVIDUAL" | "ORGANIZATION";
  minAmount?: 100000 | 200000 | 500000 | 1000000;
  maxAmount?: 100000 | 200000 | 500000 | 1000000;
  atFinalStep?: boolean;
  search?: string;
}

export const listCreances = async (query: ListCreancesQuery = {}): Promise<Paginated<CreanceFull>> => {
  const response = await apiClient.get("/creances", {
    params: {
      ...query,
      unassigned: query.unassigned === undefined ? undefined : String(query.unassigned),
      atFinalStep: query.atFinalStep === undefined ? undefined : String(query.atFinalStep),
    },
  });
  return unwrapPaginated<CreanceFull>(response);
};

export type CreanceExportFormat = "csv" | "xlsx";

export const exportCreances = async (
  format: CreanceExportFormat,
  query: ListCreancesQuery = {},
): Promise<{ blob: Blob; filename: string }> => {
  const response = await apiClient.get("/creances/export", {
    params: {
      ...query,
      format,
      unassigned: query.unassigned === undefined ? undefined : String(query.unassigned),
      atFinalStep: query.atFinalStep === undefined ? undefined : String(query.atFinalStep),
    },
    responseType: "blob",
  });
  const disposition = String(response.headers["content-disposition"] ?? "");
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `creances.${format}`;
  return { blob: response.data as Blob, filename };
};

export const getCreance = async (id: string): Promise<CreanceDetail> => {
  const response = await apiClient.get(`/creances/${id}`);
  return unwrap<CreanceDetail>(response);
};

export interface CreanceAssignmentSummary {
  userId: string | null;
  username: string | null;
  creanceCount: number;
  totalAmount: string;
}

export const getCreanceAssignmentSummary = async (): Promise<CreanceAssignmentSummary[]> => {
  const response = await apiClient.get("/creances/assignment-summary");
  return unwrap<CreanceAssignmentSummary[]>(response);
};

export const listRelanceTracks = async (): Promise<RelanceTrack[]> => {
  const response = await apiClient.get("/relance-tracks");
  return unwrap<RelanceTrack[]>(response);
};

export const setRelanceStep = async (id: string, relanceStepIndex: number): Promise<CreanceDetail> => {
  const response = await apiClient.patch(`/creances/${id}/relance-step`, { relanceStepIndex });
  return unwrap<CreanceDetail>(response);
};

export interface UpdateCreanceInput {
  status?: CreanceStatus;
  blacklistReason?: string | null;
  writeOffReason?: WriteOffReason;
}

export const updateCreance = async (id: string, input: UpdateCreanceInput): Promise<CreanceDetail> => {
  const response = await apiClient.patch(`/creances/${id}`, input);
  return unwrap<CreanceDetail>(response);
};

export const assignCreance = async (id: string, assignedUserId: string): Promise<CreanceFull> => {
  const response = await apiClient.patch(`/creances/${id}/assign`, { assignedUserId });
  return unwrap<CreanceFull>(response);
};

export interface BulkAssignResult {
  requested: number;
  assigned: number;
}

export const bulkAssignCreances = async (creanceIds: string[], assignedUserId: string): Promise<BulkAssignResult> => {
  const response = await apiClient.patch("/creances/assign", { creanceIds, assignedUserId });
  return unwrap<BulkAssignResult>(response);
};
