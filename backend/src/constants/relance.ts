// Relance (reminder) tracks — the only place these numbers/sequences live
// (rule 32). Aging is anchored on Creance.createdAt, NOT Cust_Deact_Date:
// the latter is a constant snapshot date across every source row and was
// deliberately never imported, so "days since creation" is a known
// approximation of "days since the invoice became overdue" — never treat
// it as more precise than that in naming, comments, or docs.
//
// This replaces the old universal RELANCE_STAGES model. There are now four
// distinct tracks, selected PURELY by amount (Track C vs D additionally by
// whether a phone is on file) — never by individual/organization type.
// Track selection must be recomputed fresh every time it's evaluated (at
// scheduler run time), never cached at créance creation, because amount can
// change on a billing re-import and phone can be added later by a collector.
import type { Decimal } from "decimal.js";
import type { CreanceStatus } from "../entities/Creance.js";

// A créance in one of these statuses is resolved/escalated and must never be
// scheduled for further relance action, independent of the track model above
// (rule 32 — defined once, not re-derived from track definitions).
export const RELANCE_EXCLUDED_STATUSES: readonly CreanceStatus[] = [
  "PAID",
  "DISPUTED",
  "LEGAL",
  "UNRECOVERED",
  "WRITTEN_OFF",
] as const;

// Fixed set of track-only labels for who carries out a given step. These are
// NOT real User accounts — just a label describing which party is
// responsible for that step of the process.
export enum ActorType {
  BDC = "BDC",
  ANEP = "ANEP",
  ALGERIE_POSTE = "ALGERIE_POSTE",
  COLLECTION_AGENCY = "COLLECTION_AGENCY",
  LAWYER = "LAWYER",
}

export const TRACK_IDS = ["TRACK_A", "TRACK_B", "TRACK_C", "TRACK_D"] as const;

export type TrackId = (typeof TRACK_IDS)[number];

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

// Amount thresholds driving track selection (DZD). Track C vs Track D is then
// decided by whether the account has a phone on file.
export const TRACK_A_MIN_AMOUNT = 200_000;
export const TRACK_B_MIN_AMOUNT = 30_000;

/**
 * Track A — amount >= 200,000 DZD.
 */
const TRACK_A: readonly RelanceTrackStep[] = [
  { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: ActorType.BDC },
  { stepIndex: 1, daysSinceCreation: 3, actionLabel: "REMINDER_MAIL_CALL", actor: ActorType.BDC },
  { stepIndex: 2, daysSinceCreation: 30, actionLabel: "REMINDER_LETTER", actor: ActorType.ANEP },
  { stepIndex: 3, daysSinceCreation: 45, actionLabel: "REMINDER_MAIL_CALL_2", actor: ActorType.BDC },
  { stepIndex: 4, daysSinceCreation: 60, actionLabel: "INITIATE_AMICABLE_RECOVERY", actor: ActorType.COLLECTION_AGENCY },
  { stepIndex: 5, daysSinceCreation: 120, actionLabel: "REMINDER_LETTER_2", actor: ActorType.COLLECTION_AGENCY },
  { stepIndex: 6, daysSinceCreation: 140, actionLabel: "NOTICE_SERVED_BY_BAILIFF", actor: ActorType.BDC },
  { stepIndex: 7, daysSinceCreation: 150, actionLabel: "LEGAL_ACTION", actor: ActorType.LAWYER },
] as const;

/**
 * Track B — 30,000 <= amount < 200,000 DZD.
 */
const TRACK_B: readonly RelanceTrackStep[] = [
  { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: ActorType.BDC },
  { stepIndex: 1, daysSinceCreation: 3, actionLabel: "REMINDER_MAIL_CALL", actor: ActorType.BDC },
  { stepIndex: 2, daysSinceCreation: 15, actionLabel: "REMINDER_MAIL_CALL_2", actor: ActorType.BDC },
  { stepIndex: 3, daysSinceCreation: 30, actionLabel: "REMINDER_LETTER", actor: ActorType.ANEP },
  { stepIndex: 4, daysSinceCreation: 45, actionLabel: "INITIATE_AMICABLE_RECOVERY", actor: ActorType.COLLECTION_AGENCY },
  { stepIndex: 5, daysSinceCreation: 150, actionLabel: "REMINDER_LETTER_2", actor: ActorType.ANEP },
] as const;

/**
 * Track C — amount < 30,000 DZD, has a phone on file.
 */
const TRACK_C: readonly RelanceTrackStep[] = [
  { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: ActorType.BDC },
  { stepIndex: 1, daysSinceCreation: 3, actionLabel: "REMINDER_SMS", actor: ActorType.BDC },
  { stepIndex: 2, daysSinceCreation: 15, actionLabel: "REMINDER_SMS_2", actor: ActorType.BDC },
  { stepIndex: 3, daysSinceCreation: 30, actionLabel: "REMINDER_LETTER", actor: ActorType.ALGERIE_POSTE },
  { stepIndex: 4, daysSinceCreation: 45, actionLabel: "INITIATE_AMICABLE_RECOVERY", actor: ActorType.COLLECTION_AGENCY },
  { stepIndex: 5, daysSinceCreation: 150, actionLabel: "REMINDER_LETTER_2", actor: ActorType.ALGERIE_POSTE },
] as const;

/**
 * Track D — amount < 30,000 DZD, no phone on file.
 */
const TRACK_D: readonly RelanceTrackStep[] = [
  { stepIndex: 0, daysSinceCreation: 1, actionLabel: "COLLECT_DATA_DES", actor: ActorType.BDC },
  { stepIndex: 1, daysSinceCreation: 60, actionLabel: "REMINDER_LETTER", actor: ActorType.ALGERIE_POSTE },
  { stepIndex: 2, daysSinceCreation: 120, actionLabel: "REFRESH_CONTACT_LIST", actor: ActorType.BDC },
  { stepIndex: 3, daysSinceCreation: 150, actionLabel: "REMINDER_LETTER_1", actor: ActorType.ALGERIE_POSTE },
] as const;

// Each track is an ordered list of steps (ascending by daysSinceCreation),
// keyed by TrackId so a scheduler can look up the applicable sequence after
// calling selectTrack(...).
export const RELANCE_TRACKS: Readonly<Record<TrackId, readonly RelanceTrackStep[]>> = {
  TRACK_A,
  TRACK_B,
  TRACK_C,
  TRACK_D,
} as const;

/**
 * Selects which track applies for a créance, purely from amount and whether
 * the owning account has a phone on file. Must be called fresh every time
 * it's evaluated (at scheduler run time) rather than cached, since amount can
 * change on a billing re-import and phone can be added later by a collector.
 *
 * Calling code (the scheduler that actually invokes this against real
 * créances) lands in a later prompt — this signature/implementation only
 * proves the constant shape above is usable.
 */
export const selectTrack = (amount: Decimal, hasPhone: boolean): TrackId => {
  if (amount.greaterThanOrEqualTo(TRACK_A_MIN_AMOUNT)) {
    return "TRACK_A";
  }
  if (amount.greaterThanOrEqualTo(TRACK_B_MIN_AMOUNT)) {
    return "TRACK_B";
  }
  return hasPhone ? "TRACK_C" : "TRACK_D";
};
