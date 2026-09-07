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
  | "UPDATE_ACCOUNT_STATUS"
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
  // Role-level: USER is allowed to edit créances, but the actual write must also be scoped to the assigned creance.
  EDIT_CREANCE: [UserRole.ADMIN, UserRole.USER],
  UPDATE_ACCOUNT_STATUS: [UserRole.ADMIN, UserRole.USER],
  MANAGE_USERS: [UserRole.ADMIN],
  VIEW_AUDIT_LOGS: [UserRole.ADMIN],
  RUN_RELANCE_SCHEDULER: [UserRole.ADMIN],
  UPLOAD_DOCUMENT: [UserRole.ADMIN, UserRole.USER],
  IMPORT_PAYMENT: [UserRole.ADMIN],
};

/**
 * Role-level permission check. Callers that also need a resource-level check (for example,
 * assignment ownership for EDIT_CREANCE or UPLOAD_DOCUMENT on a USER) must combine this with
 * the appropriate resource gating. The backend is the real enforcement boundary.
 */
export const can = (role: UserRole | undefined, action: PortalAction): boolean => {
  if (!role) return false;
  return PERMISSIONS[action].includes(role);
};

/** ADMIN bypasses assignment scoping server-side (see queryScoping.ts) — used for UI copy only. */
export const isScopedToAssignments = (role: UserRole | undefined): boolean => role === UserRole.USER;
