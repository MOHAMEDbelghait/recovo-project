import { UserRole } from "@/types/user";

/**
 * Role labels live in the `roles` key of each locale's message
 * dictionary (lib/i18n/messages/*.ts), read via `t(roleKey(role))` (lib/i18n/role-label.ts).
 * Never hardcode a role label anywhere else.
 */

/**
 * Actions gated in this app. Kept in sync with the permission matrix in PORTAL_CONTEXT.md — any
 * change to one changes the other. "Assign créance" and "Audit trail" are intentionally absent:
 * neither is built in V1 (see PORTAL_CONTEXT.md), so there is nothing to gate yet.
 */
export type PortalAction =
  | "VIEW_CLIENTS"
  | "VIEW_DASHBOARD"
  | "VIEW_NOTIFICATIONS"
  | "IMPORT_EXCEL"
  | "EXPORT"
  | "EDIT_CREANCE"
  | "MANAGE_USERS"
  | "VIEW_AUDIT_LOGS"
  | "RUN_RELANCE_SCHEDULER"
  | "UPLOAD_DOCUMENT"
  | "IMPORT_PAYMENT";

const PERMISSIONS: Record<PortalAction, UserRole[]> = {
  VIEW_CLIENTS: [UserRole.ADMIN, UserRole.USER],
  VIEW_DASHBOARD: [UserRole.ADMIN, UserRole.USER],
  VIEW_NOTIFICATIONS: [UserRole.ADMIN, UserRole.USER],
  IMPORT_EXCEL: [UserRole.ADMIN],
  EXPORT: [UserRole.ADMIN, UserRole.USER],
  EDIT_CREANCE: [UserRole.ADMIN],
  MANAGE_USERS: [UserRole.ADMIN],
  VIEW_AUDIT_LOGS: [UserRole.ADMIN],
  RUN_RELANCE_SCHEDULER: [UserRole.ADMIN],
  UPLOAD_DOCUMENT: [UserRole.ADMIN, UserRole.USER],
  IMPORT_PAYMENT: [UserRole.ADMIN],
};

/**
 * The single source of truth every gate (nav item, button, route) must call. This is UX-layer
 * gating only — the backend is the real enforcement boundary (see frontend-agent-rules.md §12).
 */
export const can = (role: UserRole | undefined, action: PortalAction): boolean => {
  if (!role) return false;
  return PERMISSIONS[action].includes(role);
};

/** ADMIN bypasses assignment scoping server-side (see queryScoping.ts) — used for UI copy only. */
export const isScopedToAssignments = (role: UserRole | undefined): boolean => role === UserRole.USER;
