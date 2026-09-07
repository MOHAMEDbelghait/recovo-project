// Single source of truth for audit action names — import this everywhere
// instead of typing action strings by hand (rule 32). Add new actions here
// as modules are built; the AuditAction type keeps audit() call sites
// type-checked against this list.

export const AUDIT_ACTIONS = {
  AUTH_LOGIN: "AUTH_LOGIN",
  AUTH_LOGIN_FAILED: "AUTH_LOGIN_FAILED",
  AUTH_LOGOUT: "AUTH_LOGOUT",

  USER_CREATED: "USER_CREATED",
  USER_UPDATED: "USER_UPDATED",
  USER_DEACTIVATED: "USER_DEACTIVATED",

  CLIENT_CREATED: "CLIENT_CREATED",
  CLIENT_UPDATED: "CLIENT_UPDATED",

  ACCOUNT_STATUS_CHANGED: "ACCOUNT_STATUS_CHANGED",

  CREANCE_CREATED: "CREANCE_CREATED",
  CREANCE_STATUS_CHANGED: "CREANCE_STATUS_CHANGED",
  // Fired specifically when a créance transitions TO WRITTEN_OFF, alongside
  // the general CREANCE_STATUS_CHANGED audit. The payload records the reason.
  WRITE_OFF_APPLIED: "WRITE_OFF_APPLIED",
  CREANCE_REASSIGNED: "CREANCE_REASSIGNED",
  // Fired when a USER deliberately fetches a créance assigned to someone else,
  // so the audit trail records "who looked at whose work". Not fired for list
  // views, unassigned créances, a user viewing their own, or ADMIN.
  CREANCE_VIEWED_OTHER_USER: "CREANCE_VIEWED_OTHER_USER",
  // Fired once for a bulk assignment operation, with the target user and
  // affected créance IDs in the payload. Avoids creating one audit row per
  // créance for large bulk assignments.
  BULK_CREANCE_REASSIGNED: "BULK_CREANCE_REASSIGNED",
  // Written by the relance scheduler when a créance's relanceStepIndex moves
  // forward. The audit entry IS the "send" step for now — its payload says
  // "would have sent via {actor}", nothing is actually transmitted (no
  // SMS/email/voice provider is wired up in this pass).
  RELANCE_STEP_ADVANCED: "RELANCE_STEP_ADVANCED",
  // Written by the manual override endpoint. Deliberately a different action
  // from RELANCE_STEP_ADVANCED so the audit trail can distinguish a human
  // override from the scheduler at a glance.
  RELANCE_STEP_MANUALLY_SET: "RELANCE_STEP_MANUALLY_SET",

  INTERACTION_LOGGED: "INTERACTION_LOGGED",
  // Fired when an interaction is edited. Payload carries the changed fields with
  // their old/new values so the audit trail can reconstruct what was corrected.
  INTERACTION_MODIFIED: "INTERACTION_MODIFIED",

  BILLING_SYNC_COMPLETED: "BILLING_SYNC_COMPLETED",
  BILLING_SYNC_FAILED: "BILLING_SYNC_FAILED",

  PAYMENT_IMPORT_COMPLETED: "PAYMENT_IMPORT_COMPLETED",
  PAYMENT_IMPORT_FAILED: "PAYMENT_IMPORT_FAILED",

  FILE_UPLOADED: "FILE_UPLOADED",
  FILE_DOWNLOADED: "FILE_DOWNLOADED",
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];