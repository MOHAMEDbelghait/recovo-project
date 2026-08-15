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

  CREANCE_CREATED: "CREANCE_CREATED",
  CREANCE_STATUS_CHANGED: "CREANCE_STATUS_CHANGED",
  CREANCE_REASSIGNED: "CREANCE_REASSIGNED",
  // Written by the relance scheduler when a créance's relanceStage moves
  // forward. The audit entry IS the "send" step for now — its payload says
  // "would have sent via {channel}", nothing is actually transmitted (no
  // SMS/email/voice provider is wired up in this pass).
  RELANCE_STAGE_ADVANCED: "RELANCE_STAGE_ADVANCED",
  // Written by the manual override endpoint. Deliberately a different action
  // from RELANCE_STAGE_ADVANCED so the audit trail can distinguish a human
  // override from the scheduler at a glance.
  RELANCE_STAGE_MANUALLY_SET: "RELANCE_STAGE_MANUALLY_SET",

  INTERACTION_LOGGED: "INTERACTION_LOGGED",

  BILLING_SYNC_COMPLETED: "BILLING_SYNC_COMPLETED",
  BILLING_SYNC_FAILED: "BILLING_SYNC_FAILED",

  FILE_UPLOADED: "FILE_UPLOADED",
  FILE_DOWNLOADED: "FILE_DOWNLOADED",
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];