/**
 * Relance (reminder) shared types and excluded statuses.
 *
 * The fixed A/B/C/D track tables have been replaced by configurable
 * RecoveryProcess/Version/Step definitions. This file now only keeps the
 * action/actor labels that steps reference through their actionConfig, and
 * the set of créance statuses that exclude a case from scheduled relance.
 */
import type { CreanceStatus } from "../entities/Creance.js";

// A créance in one of these statuses is resolved/escalated and must never be
// scheduled for further relance action, independent of the process model above.
export const RELANCE_EXCLUDED_STATUSES: readonly CreanceStatus[] = [
  "PAID",
  "DISPUTED",
  "LEGAL",
  "UNRECOVERED",
  "WRITTEN_OFF",
] as const;

// Fixed set of track-only labels for who carries out a given step. These are
// NOT real User accounts — just a label describing which party is
// responsible for that step of the process. They live here so the scheduler
// and timeline can type-check action labels parsed from a step's actionConfig.
export enum ActorType {
  BDC = "BDC",
  ANEP = "ANEP",
  ALGERIE_POSTE = "ALGERIE_POSTE",
  COLLECTION_AGENCY = "COLLECTION_AGENCY",
  LAWYER = "LAWYER",
}

export const RELANCE_ACTION_LABELS = [
  "COLLECT_DATA_DES",
  "REMINDER_MAIL_CALL",
  "REMINDER_MAIL_CALL_2",
  "REMINDER_LETTER",
  "REMINDER_LETTER_1",
  "REMINDER_LETTER_2",
  "REMINDER_SMS",
  "REMINDER_SMS_2",
  "INITIATE_AMICABLE_RECOVERY",
  "REFRESH_CONTACT_LIST",
  "NOTICE_SERVED_BY_BAILIFF",
  "LEGAL_ACTION",
] as const;

export type RelanceActionLabel = (typeof RELANCE_ACTION_LABELS)[number];

export interface RelanceTrackStep {
  stepIndex: number;
  daysSinceCreation: number;
  actionLabel: RelanceActionLabel;
  actor: ActorType;
}

// Amount thresholds that the legacy track selection used. Kept only as
// reference data for migrations/tests; new version selection uses the
// RecoveryProcessVersion condition tree.
export const TRACK_A_MIN_AMOUNT = 200_000;
export const TRACK_B_MIN_AMOUNT = 30_000;
