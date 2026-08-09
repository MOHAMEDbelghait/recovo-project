import type { Decimal } from "decimal.js";

/**
 * One data row lifted out of the uploaded .xlsx, with source column names
 * mapped to camelCase. Columns present in the sheet but not listed here are
 * ignored on purpose (Cust_Active_Date, Cust_Deact_Date and anything else the
 * export happens to include).
 */
export type ParsedBillingRow = {
  /** 1-based row number in the sheet, for per-row error logging. */
  rowNumber: number;
  custcode: string | null;
  nomCompte: string | null;
  prenomCompte: string | null;
  wilaya: string | null;
  address: string | null;
  csType: string | null;
  csGroup: string | null;
  cardNum: string | null;
  numRegistre: string | null;
  totFactureIn: Decimal | null;
  nbreFactureImpayer: number | null;
  montantEng: Decimal | null;
  reasonBlacklist: string | null;
};

export type BillingImportSummary = {
  recordsProcessed: number;
  recordsSkipped: number;
  clientsCreated: number;
  creancesCreated: number;
  creancesUpdated: number;
};

/**
 * Request metadata the service needs for the audit trail — passed as plain
 * data so the service never touches req/res (rule 3).
 */
export type BillingImportActor = {
  userId: string;
  username: string;
  ipAddress: string | null;
  userAgent: string | null;
};
