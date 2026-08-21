import { apiClient, unwrap, unwrapPaginated } from "@/lib/api/client";
import type { Paginated } from "@/types/api";
import type { AuditLogDetail, AuditLogSummary } from "@/types/audit-log";

export interface ListAuditLogsQuery {
  page?: number;
  limit?: number;
  userId?: string;
  action?: string;
  entity?: string;
  from?: string;
  to?: string;
}

export const listAuditLogs = async (query: ListAuditLogsQuery): Promise<Paginated<AuditLogSummary>> => {
  const response = await apiClient.get("/audit-logs", { params: query });
  return unwrapPaginated<AuditLogSummary>(response);
};

export const getAuditLog = async (id: string): Promise<AuditLogDetail> => {
  const response = await apiClient.get(`/audit-logs/${id}`);
  return unwrap<AuditLogDetail>(response);
};
