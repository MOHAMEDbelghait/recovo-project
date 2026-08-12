import ExcelJS from "exceljs";
import { Decimal } from "decimal.js";
import { AppError } from "../../utils/AppError.js";
import type { ParsedBillingRow } from "./billing-import.types.js";

/**
 * Source columns we read, keyed by their exact header names in the export
 * (matched case-insensitively). Any other column in the sheet is ignored —
 * previously-skipped columns that are now persisted have been added below.
 */
export const SOURCE_COLUMNS = {
  custcode: "custcode",
  nomCompte: "Nom_Compte",
  prenomCompte: "Prenom_Compte",
  wilaya: "wilaya",
  address: "Adress",
  csType: "cs_type",
  csGroup: "Cs_Group",
  cardNum: "Card_Num",
  numRegistre: "Num_Registre",
  totFactureIn: "Tot_Facture_In",
  nbreFactureImpayer: "Nbre_Facture_Impayer",
  montantEng: "montant_eng",
  reasonBlacklist: "REASON_BLACKLIST",
  // Previously skipped — now captured:
  commercialCode: "Commercial",
  accountActiveDate: "Cust_Active_Date",
  accountSnapshotDeactDate: "Cust_Deact_Date",
  totalFactureRaw: "Tot_Facture",
  totalFactureDp: "Tot_Facture_Dp",
  totalFactureCo: "Tot_Facture_Co",
  paidInvoiceCount: "Nbre_Facture_Payer",
  totalGcRaw: "total_gc",
  referenceBL: "references BL",
  birthdate: "Birthdate",
} as const;

type SourceField = keyof typeof SOURCE_COLUMNS;

// Without these four nothing can be imported; the rest may be legitimately
// empty on individual rows.
const REQUIRED_COLUMNS: SourceField[] = [
  "custcode",
  "csType",
  "totFactureIn",
  "nbreFactureImpayer",
];

/** Flattens an exceljs cell to trimmed text, or null when effectively empty. */
const cellText = (value: ExcelJS.CellValue): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("richText" in value) {
      return cellText(value.richText.map((part) => part.text).join(""));
    }
    if ("result" in value) return cellText(value.result);
    if ("text" in value) return cellText(value.text);
    return null;
  }
  const text = String(value).trim();
  return text === "" ? null : text;
};

const cellDecimal = (value: ExcelJS.CellValue, column: string): Decimal | null => {
  const text = cellText(value);
  if (text === null) return null;
  try {
    return new Decimal(text.replace(/\s/g, "").replace(",", "."));
  } catch {
    throw new Error(`Column "${column}" holds a non-numeric value: "${text}"`);
  }
};

const cellInteger = (value: ExcelJS.CellValue, column: string): number | null => {
  const decimal = cellDecimal(value, column);
  if (decimal === null) return null;
  if (!decimal.isInteger()) {
    throw new Error(`Column "${column}" holds a non-integer value: "${decimal}"`);
  }
  return decimal.toNumber();
};

/**
 * Extracts a Date from a cell. ExcelJS already deserialises Excel date serial
 * numbers to JS Date objects, so a Date value is returned as-is. Text fallback
 * for sheets saved via CSV path or other re-saves.
 */
const cellDate = (value: ExcelJS.CellValue): Date | null => {
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }
  const text = cellText(value);
  if (text === null) return null;
  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? null : parsed;
};

/** The source writes the literal string "NULL" for empty blacklist reasons. */
const normalizeBlacklistReason = (raw: string | null): string | null =>
  raw === null || raw === "NULL" ? null : raw;

/**
 * Reads the uploaded workbook (single data sheet, header row first) into
 * typed rows. Throws AppError(400) when the file is not a recognizable
 * billing export — that is a caller mistake, not a server fault.
 */
export const parseFile = async (buffer: Buffer): Promise<ParsedBillingRow[]> => {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    throw new AppError(
      "The uploaded file could not be read as an .xlsx workbook. Upload the billing export as-is, without re-saving it in another format.",
      400,
    );
  }

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 1) {
    throw new AppError("The uploaded workbook has no data sheet.", 400);
  }

  const headerRow = sheet.getRow(1);
  const columnIndexByField = new Map<SourceField, number>();
  headerRow.eachCell((cell, colNumber) => {
    const header = cellText(cell.value)?.toLowerCase();
    if (!header) return;
    for (const [field, sourceName] of Object.entries(SOURCE_COLUMNS)) {
      if (sourceName.toLowerCase() === header) {
        columnIndexByField.set(field as SourceField, colNumber);
      }
    }
  });

  const missing = REQUIRED_COLUMNS.filter((field) => !columnIndexByField.has(field));
  if (missing.length > 0) {
    const names = missing.map((field) => SOURCE_COLUMNS[field]).join(", ");
    throw new AppError(
      `The uploaded file is missing required column(s): ${names}. Make sure this is the billing export with its original header row.`,
      400,
    );
  }

  const rows: ParsedBillingRow[] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const value = (field: SourceField): ExcelJS.CellValue => {
      const index = columnIndexByField.get(field);
      return index === undefined ? null : row.getCell(index).value;
    };

    // Trailing formatting-only rows come back as fully empty — not data errors.
    if (row.actualCellCount === 0 || cellText(value("custcode")) === null) continue;

    rows.push({
      rowNumber,
      custcode: cellText(value("custcode")),
      nomCompte: cellText(value("nomCompte")),
      prenomCompte: cellText(value("prenomCompte")),
      wilaya: cellText(value("wilaya")),
      address: cellText(value("address")),
      csType: cellText(value("csType")),
      csGroup: cellText(value("csGroup")),
      cardNum: cellText(value("cardNum")),
      numRegistre: cellText(value("numRegistre")),
      totFactureIn: cellDecimal(value("totFactureIn"), SOURCE_COLUMNS.totFactureIn),
      nbreFactureImpayer: cellInteger(
        value("nbreFactureImpayer"),
        SOURCE_COLUMNS.nbreFactureImpayer,
      ),
      montantEng: cellDecimal(value("montantEng"), SOURCE_COLUMNS.montantEng),
      reasonBlacklist: normalizeBlacklistReason(cellText(value("reasonBlacklist"))),
      // Newly captured fields:
      commercialCode: cellText(value("commercialCode")),
      accountActiveDate: cellDate(value("accountActiveDate")),
      accountSnapshotDeactDate: cellDate(value("accountSnapshotDeactDate")),
      totalFactureRaw: cellDecimal(value("totalFactureRaw"), SOURCE_COLUMNS.totalFactureRaw),
      totalFactureDp: cellDecimal(value("totalFactureDp"), SOURCE_COLUMNS.totalFactureDp),
      totalFactureCo: cellDecimal(value("totalFactureCo"), SOURCE_COLUMNS.totalFactureCo),
      paidInvoiceCount: cellInteger(value("paidInvoiceCount"), SOURCE_COLUMNS.paidInvoiceCount),
      totalGcRaw: cellDecimal(value("totalGcRaw"), SOURCE_COLUMNS.totalGcRaw),
      referenceBL: cellText(value("referenceBL")),
      birthdate: cellDate(value("birthdate")),
    });
  }

  return rows;
};
