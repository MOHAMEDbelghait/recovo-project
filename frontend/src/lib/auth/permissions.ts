import { UserRole } from "@/types/user";

/**
 * The backend's UserRole enum values don't match the product's role names — this mapping is
 * load-bearing (see PORTAL_CONTEXT.md). It now lives in the `roles` key of each locale's message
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
  | "IMPORT_EXCEL"
  | "EXPORT"
  | "EDIT_CREANCE"
  | "MANAGE_USERS"
  | "UPLOAD_DOCUMENT";

const PERMISSIONS: Record<PortalAction, UserRole[]> = {
  VIEW_CLIENTS: [UserRole.ADMIN, UserRole.SUPER_USER, UserRole.USER],
  VIEW_DASHBOARD: [UserRole.ADMIN, UserRole.SUPER_USER, UserRole.USER],
  IMPORT_EXCEL: [UserRole.ADMIN, UserRole.SUPER_USER],
  EXPORT: [UserRole.ADMIN, UserRole.SUPER_USER, UserRole.USER],
  EDIT_CREANCE: [UserRole.ADMIN, UserRole.SUPER_USER],
  MANAGE_USERS: [UserRole.ADMIN],
  UPLOAD_DOCUMENT: [UserRole.ADMIN, UserRole.SUPER_USER, UserRole.USER],
};

/**
 * The single source of truth every gate (nav item, button, route) must call. This is UX-layer
 * gating only — the backend is the real enforcement boundary (see frontend-agent-rules.md §12).
 */
export const can = (role: UserRole | undefined, action: PortalAction): boolean => {
  if (!role) return false;
  return PERMISSIONS[action].includes(role);
};

/** ADMIN and SUPER_USER bypass assignment scoping server-side (see queryScoping.ts) — used for UI copy only. */
export const isScopedToAssignments = (role: UserRole | undefined): boolean => role === UserRole.USER;
