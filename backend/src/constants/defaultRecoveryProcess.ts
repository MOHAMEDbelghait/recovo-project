/**
 * Stable identifiers and seed data for the default recovery process that
 * structurally mirrors the legacy A/B/C/D relance tracks.
 *
 * This file is intentionally free of entity/runtime imports so it can be shared
 * by the TypeORM migration and application code.
 */

export const DEFAULT_RECOVERY_PROCESS_ID = "00000000-0000-0000-0000-000000000001";

export const DEFAULT_RECOVERY_VERSION_IDS = {
  TRACK_A: "00000000-0000-0000-0000-0000000000A1",
  TRACK_B: "00000000-0000-0000-0000-0000000000B1",
  TRACK_C: "00000000-0000-0000-0000-0000000000C1",
  TRACK_D: "00000000-0000-0000-0000-0000000000D1",
} as const;

export const DEFAULT_RECOVERY_VERSION_ORDER = [
  DEFAULT_RECOVERY_VERSION_IDS.TRACK_A,
  DEFAULT_RECOVERY_VERSION_IDS.TRACK_B,
  DEFAULT_RECOVERY_VERSION_IDS.TRACK_C,
  DEFAULT_RECOVERY_VERSION_IDS.TRACK_D,
] as const;

export const versionIdToTrackId = (versionId: string): string | null => {
  const idx = DEFAULT_RECOVERY_VERSION_ORDER.indexOf(versionId as (typeof DEFAULT_RECOVERY_VERSION_ORDER)[number]);
  if (idx === -1) return null;
  return `TRACK_${String.fromCharCode(65 + idx)}`;
};

export interface LegacyStepSeed {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: string;
  actor: string;
}

export const DEFAULT_RECOVERY_VERSION_STEPS: Record<string, readonly LegacyStepSeed[]> = {
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_A]: [
    { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: "BDC" },
    { stepIndex: 1, daysSinceCreation: 3, actionLabel: "REMINDER_MAIL_CALL", actor: "BDC" },
    { stepIndex: 2, daysSinceCreation: 30, actionLabel: "REMINDER_LETTER", actor: "ANEP" },
    { stepIndex: 3, daysSinceCreation: 45, actionLabel: "REMINDER_MAIL_CALL_2", actor: "BDC" },
    { stepIndex: 4, daysSinceCreation: 60, actionLabel: "INITIATE_AMICABLE_RECOVERY", actor: "COLLECTION_AGENCY" },
    { stepIndex: 5, daysSinceCreation: 120, actionLabel: "REMINDER_LETTER_2", actor: "COLLECTION_AGENCY" },
    { stepIndex: 6, daysSinceCreation: 140, actionLabel: "NOTICE_SERVED_BY_BAILIFF", actor: "BDC" },
    { stepIndex: 7, daysSinceCreation: 150, actionLabel: "LEGAL_ACTION", actor: "LAWYER" },
  ],
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_B]: [
    { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: "BDC" },
    { stepIndex: 1, daysSinceCreation: 3, actionLabel: "REMINDER_MAIL_CALL", actor: "BDC" },
    { stepIndex: 2, daysSinceCreation: 15, actionLabel: "REMINDER_MAIL_CALL_2", actor: "BDC" },
    { stepIndex: 3, daysSinceCreation: 30, actionLabel: "REMINDER_LETTER", actor: "ANEP" },
    { stepIndex: 4, daysSinceCreation: 45, actionLabel: "INITIATE_AMICABLE_RECOVERY", actor: "COLLECTION_AGENCY" },
    { stepIndex: 5, daysSinceCreation: 150, actionLabel: "REMINDER_LETTER_2", actor: "ANEP" },
  ],
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_C]: [
    { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: "BDC" },
    { stepIndex: 1, daysSinceCreation: 3, actionLabel: "REMINDER_SMS", actor: "BDC" },
    { stepIndex: 2, daysSinceCreation: 15, actionLabel: "REMINDER_SMS_2", actor: "BDC" },
    { stepIndex: 3, daysSinceCreation: 30, actionLabel: "REMINDER_LETTER", actor: "ALGERIE_POSTE" },
    { stepIndex: 4, daysSinceCreation: 45, actionLabel: "INITIATE_AMICABLE_RECOVERY", actor: "COLLECTION_AGENCY" },
    { stepIndex: 5, daysSinceCreation: 150, actionLabel: "REMINDER_LETTER_2", actor: "ALGERIE_POSTE" },
  ],
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_D]: [
    { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: "BDC" },
    { stepIndex: 1, daysSinceCreation: 60, actionLabel: "REMINDER_LETTER", actor: "ALGERIE_POSTE" },
    { stepIndex: 2, daysSinceCreation: 120, actionLabel: "REFRESH_CONTACT_LIST", actor: "BDC" },
    { stepIndex: 3, daysSinceCreation: 150, actionLabel: "REMINDER_LETTER_1", actor: "ALGERIE_POSTE" },
  ],
};

export const DEFAULT_RECOVERY_VERSION_CONDITIONS: Record<string, string> = {
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_A]: JSON.stringify({
    type: "group",
    operator: "AND",
    children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 200000 }],
  }),
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_B]: JSON.stringify({
    type: "group",
    operator: "AND",
    children: [
      { type: "condition", field: "AMOUNT", operator: ">=", value: 30000 },
      { type: "condition", field: "AMOUNT", operator: "<", value: 200000 },
    ],
  }),
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_C]: JSON.stringify({
    type: "group",
    operator: "AND",
    children: [
      { type: "condition", field: "AMOUNT", operator: "<", value: 30000 },
      { type: "condition", field: "UNPAID_INVOICE_COUNT", operator: ">=", value: 0 },
    ],
  }),
  [DEFAULT_RECOVERY_VERSION_IDS.TRACK_D]: JSON.stringify({
    type: "group",
    operator: "AND",
    children: [
      { type: "condition", field: "AMOUNT", operator: "<", value: 30000 },
      { type: "condition", field: "UNPAID_INVOICE_COUNT", operator: ">=", value: 0 },
    ],
  }),
};
