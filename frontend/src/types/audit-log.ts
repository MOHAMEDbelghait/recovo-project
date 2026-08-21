export interface AuditLogSummary {
  id: string;
  userId: string | null;
  username: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface AuditLogDetail extends AuditLogSummary {
  payload: Record<string, unknown> | null;
}
