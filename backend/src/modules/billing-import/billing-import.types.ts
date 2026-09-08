import type { Decimal } from "decimal.js";

/**
 * One data row lifted out of the uploaded .xlsx, with source column names
 * mapped to camelCase.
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
  // Fields previously skipped — now captured and persisted:
  commercialCode: string | null;       // Commercial
  accountActiveDate: Date | null;      // Cust_Active_Date
  accountSnapshotDeactDate: Date | null; // Cust_Deact_Date
  totalFactureRaw: Decimal | null;     // Tot_Facture
  totalFactureDp: Decimal | null;      // Tot_Facture_Dp
  totalFactureCo: Decimal | null;      // Tot_Facture_Co
  paidInvoiceCount: number | null;     // Nbre_Facture_Payer
  totalGcRaw: Decimal | null;          // total_gc
  referenceBL: string | null;          // references BL
  birthdate: Date | null;              // Birthdate (INDIVIDUAL clients only)
};

export type BillingRowError = {
  /** 1-based row number in the source file. */
  row: number;
  /** The source column name that failed validation, or a generic label. */
  field: string;
  /** Human-readable reason, actionable and non-technical. */
  reason: string;
};

export type ParsedBillingFile = {
  /** Valid billing rows that can be imported. */
  rows: ParsedBillingRow[];
  /** Row-level validation errors found during parsing. */
  errors: BillingRowError[];
  /** Total number of data rows encountered (valid + invalid). */
  rowCount: number;
};

export type BillingImportSummary = {
  recordsProcessed: number;
  recordsSkipped: number;
  clientsCreated: number;
  accountsCreated: number;
  accountsUpdated: number;
  creancesCreated: number;
  creancesUpdated: number;
  multiCreanceAccountsFound: number;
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

