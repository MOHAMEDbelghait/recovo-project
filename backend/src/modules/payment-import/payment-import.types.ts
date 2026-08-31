import type { Decimal } from "decimal.js";
import type { PaymentImportStatus } from "../../entities/PaymentImport.js";

/**
 * Request metadata the service needs for the audit trail — passed as plain
 * data so the service never touches req/res (rule 3).
 */
export type PaymentImportActor = {
  userId: string;
  username: string;
  ipAddress: string | null;
  userAgent: string | null;
};

/**
 * The persisted result of a payment import run, returned to the caller.
 */
export type PaymentImportSummary = {
  importId: string;
  filename: string;
  fileDate: string;
  status: PaymentImportStatus;
  recordsProcessed: number;
  recordsImported: number;
  recordsUnmatched: number;
  recordsFailed: number;
  /**
   * Valid Payment rows inserted against an Account that had NO active Creance
   * at import time. The payments are still persisted (legitimate confirmed
   * transactions) — this counter only makes the "no open recovery case"
   * situation visible. Rows here are already counted in `recordsImported`;
   * this is informational, not a failure indicator.
   */
  recordsWithoutActiveCreance: number;
};

/**
 * A valid parsed payment row that could not be matched to an Account by its
 * grand_compte (Account.custcode). Kept in the import result so the admin
 * can identify the unmatched records.
 */
export type UnmatchedPaymentRow = {
  rowNumber: number;
  grandCompte: string;
  amount: Decimal;
  paymentDate: Date;
  reason: string;
};

/**
 * One validated payment row lifted out of the IT payment CSV
 * (FI119_TRAITE_POS_[YYYYMMDD].csv), with source column names mapped to
 * camelCase. Every row represents one confirmed payment transaction.
 *
 * Source columns (exact CSV header names, matched case-insensitively):
 *   grand_compte      → grandCompte      (Account.custcode — the link key)
 *   NOM_COMPTE        → accountName      (display-only, not a business key)
 *   msisdn_client     → clientPhone      (display-only)
 *   num_serie         → numSerie         (receipt serial)
 *   date_payment      → paymentDate      (calendar date, normalized to UTC)
 *   wos               → wos              (raw source flag, meaning unconfirmed)
 *   cod_caisse        → codCaisse        (cashier/register code)
 *   num_doc           → numDoc           (document number — leading zeros preserved)
 *   libelle           → paymentMethodRaw (raw payment-method label, no enum yet)
 *   mnt_timbre        → stampAmount      (fiscal stamp amount, nullable)
 *   Produit           → product          (product label, nullable)
 *   Situation         → situation        (situation label, nullable)
 *   montant_payer     → amount           (the confirmed payment amount)
 *
 * `grandCompte` is preserved exactly as a string identifier — it is NOT
 * parsed as a number because it maps to Account.custcode (rule 10).
 *
 * `numDoc` and other identifier fields preserve leading zeros — they are
 * never coerced to numbers (rule 10).
 */
export type ParsedPaymentRow = {
  /** 1-based row number in the CSV (header is row 1, data starts at row 2). */
  rowNumber: number;
  grandCompte: string;
  accountName: string | null;
  clientPhone: string | null;
  numSerie: string | null;
  paymentDate: Date;
  wos: string | null;
  codCaisse: string | null;
  numDoc: string | null;
  paymentMethodRaw: string | null;
  stampAmount: Decimal | null;
  product: string | null;
  situation: string | null;
  amount: Decimal;
};

/**
 * A row-level validation error. The parser collects all row errors rather
 * than aborting on the first bad row — the caller decides whether to
 * proceed with the valid rows or reject the whole file.
 */
export type PaymentRowError = {
  /** 1-based row number in the CSV. */
  row: number;
  /** The source column name that failed validation. */
  field: string;
  /** Human-readable reason, actionable and non-technical. */
  reason: string;
};

/**
 * The complete result of parsing one payment CSV file.
 *
 * `rows` contains every valid row — NO deduplication is performed. Multiple
 * rows with the same `grandCompte` are legitimate separate payment
 * transactions and are all preserved (business rule 6).
 *
 * `errors` contains every row-level validation error found. File-level
 * errors (invalid filename, missing required header, malformed CSV) are
 * thrown as AppError before this result is ever returned.
 */
export type ParsedPaymentFile = {
  filename: string;
  /** Calendar date extracted from the filename (YYYYMMDD portion). */
  fileDate: Date;
  rows: ParsedPaymentRow[];
  errors: PaymentRowError[];
  rowCount: number;
};
