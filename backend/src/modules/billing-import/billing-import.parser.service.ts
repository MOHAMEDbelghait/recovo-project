import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { Decimal } from "decimal.js";
import path from "node:path";
import { AppError } from "../../utils/AppError.js";
import {
  parseDecimal as parseAmount,
  parsePaymentDate as parseDelimitedDate,
} from "../payment-import/payment-import.parser.js";
import type {
  BillingRowError,
  ParsedBillingFile,
  ParsedBillingRow,
} from "./billing-import.types.js";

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

type Converters = {
  text: (raw: unknown, field: string) => string | null;
  decimal: (raw: unknown, field: string) => Decimal | null;
  integer: (raw: unknown, field: string) => number | null;
  date: (raw: unknown, field: string) => Date | null;
};

/** Flattens an exceljs cell to trimmed text, or null when effectively empty. */
const cellText = (value: ExcelJS.CellValue): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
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

const xlsxConverters: Converters = {
  text: (raw, _field) => cellText(raw as ExcelJS.CellValue),
  decimal: (raw, field) => cellDecimal(raw as ExcelJS.CellValue, field),
  integer: (raw, field) => cellInteger(raw as ExcelJS.CellValue, field),
  date: (raw, _field) => cellDate(raw as ExcelJS.CellValue),
};

const normalizeString = (raw: string | undefined | null): string | null => {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  return trimmed === "" ? null : trimmed;
};

const csvConverters: Converters = {
  text: (raw, _field) => normalizeString(raw as string | null),
  decimal: (raw, field) => {
    const text = normalizeString(raw as string | null);
    if (text === null) return null;
    return parseAmount(text, field);
  },
  integer: (raw, field) => {
    const text = normalizeString(raw as string | null);
    if (text === null) return null;
    const d = parseAmount(text, field);
    if (!d.isInteger()) {
      throw new Error(`Column "${field}" holds a non-integer value: "${d}"`);
    }
    return d.toNumber();
  },
  date: (raw, field) => {
    const text = normalizeString(raw as string | null);
    if (text === null) return null;
    return parseDelimitedDate(text, field);
  },
};

function buildBillingRow(
  record: Partial<Record<SourceField, unknown>>,
  rowNumber: number,
  converters: Converters,
): { row: ParsedBillingRow | null; errors: BillingRowError[] } {
  const errors: BillingRowError[] = [];
  const hasErrorFor = (field: SourceField) =>
    errors.some((e) => e.field === SOURCE_COLUMNS[field]);

  const getString = (field: SourceField): string | null =>
    record[field] === undefined
      ? null
      : converters.text(record[field], SOURCE_COLUMNS[field]);

  const getDecimal = (field: SourceField): Decimal | null => {
    if (record[field] === undefined) return null;
    try {
      return converters.decimal(record[field], SOURCE_COLUMNS[field]);
    } catch (err) {
      errors.push({
        row: rowNumber,
        field: SOURCE_COLUMNS[field],
        reason: (err as Error).message,
      });
      return null;
    }
  };

  const getInteger = (field: SourceField): number | null => {
    if (record[field] === undefined) return null;
    try {
      return converters.integer(record[field], SOURCE_COLUMNS[field]);
    } catch (err) {
      errors.push({
        row: rowNumber,
        field: SOURCE_COLUMNS[field],
        reason: (err as Error).message,
      });
      return null;
    }
  };

  const getDate = (field: SourceField): Date | null => {
    if (record[field] === undefined) return null;
    try {
      return converters.date(record[field], SOURCE_COLUMNS[field]);
    } catch (err) {
      errors.push({
        row: rowNumber,
        field: SOURCE_COLUMNS[field],
        reason: (err as Error).message,
      });
      return null;
    }
  };

  const custcode = getString("custcode");
  if (custcode === null && !hasErrorFor("custcode")) {
    errors.push({
      row: rowNumber,
      field: SOURCE_COLUMNS.custcode,
      reason: "custcode is required and must not be empty",
    });
  }

  const csType = getString("csType");
  if (csType === null && !hasErrorFor("csType")) {
    errors.push({
      row: rowNumber,
      field: SOURCE_COLUMNS.csType,
      reason: "cs_type is required and must not be empty",
    });
  }

  const totFactureIn = getDecimal("totFactureIn");
  if (totFactureIn === null && !hasErrorFor("totFactureIn")) {
    errors.push({
      row: rowNumber,
      field: SOURCE_COLUMNS.totFactureIn,
      reason: "Tot_Facture_In is required and must not be empty",
    });
  }

  const nbreFactureImpayer = getInteger("nbreFactureImpayer");
  if (nbreFactureImpayer === null && !hasErrorFor("nbreFactureImpayer")) {
    errors.push({
      row: rowNumber,
      field: SOURCE_COLUMNS.nbreFactureImpayer,
      reason: "Nbre_Facture_Impayer is required and must not be empty",
    });
  }

  const nomCompte = getString("nomCompte");
  const prenomCompte = getString("prenomCompte");
  const wilaya = getString("wilaya");
  const address = getString("address");
  const csGroup = getString("csGroup");
  const cardNum = getString("cardNum");
  const numRegistre = getString("numRegistre");
  const montantEng = getDecimal("montantEng");
  const reasonBlacklist = normalizeBlacklistReason(getString("reasonBlacklist"));
  const commercialCode = getString("commercialCode");
  const accountActiveDate = getDate("accountActiveDate");
  const accountSnapshotDeactDate = getDate("accountSnapshotDeactDate");
  const totalFactureRaw = getDecimal("totalFactureRaw");
  const totalFactureDp = getDecimal("totalFactureDp");
  const totalFactureCo = getDecimal("totalFactureCo");
  const paidInvoiceCount = getInteger("paidInvoiceCount");
  const totalGcRaw = getDecimal("totalGcRaw");
  const referenceBL = getString("referenceBL");
  const birthdate = getDate("birthdate");

  if (errors.length > 0) {
    return { row: null, errors };
  }

  return {
    row: {
      rowNumber,
      custcode,
      nomCompte,
      prenomCompte,
      wilaya,
      address,
      csType,
      csGroup,
      cardNum,
      numRegistre,
      totFactureIn,
      nbreFactureImpayer,
      montantEng,
      reasonBlacklist,
      commercialCode,
      accountActiveDate,
      accountSnapshotDeactDate,
      totalFactureRaw,
      totalFactureDp,
      totalFactureCo,
      paidInvoiceCount,
      totalGcRaw,
      referenceBL,
      birthdate,
    } as ParsedBillingRow,
    errors: [],
  };
}

function buildColumnMap(headerKeys: string[]): Map<SourceField, string> {
  const map = new Map<SourceField, string>();
  for (const [field, sourceName] of Object.entries(SOURCE_COLUMNS)) {
    const found = headerKeys.find(
      (key) => key.toLowerCase() === sourceName.toLowerCase(),
    );
    if (found) {
      map.set(field as SourceField, found);
    }
  }
  return map;
}

function assertRequiredColumns(map: Map<SourceField, string>): void {
  const missing = REQUIRED_COLUMNS.filter((field) => !map.has(field));
  if (missing.length > 0) {
    const names = missing.map((field) => SOURCE_COLUMNS[field]).join(", ");
    throw new AppError(
      `The uploaded file is missing required column(s): ${names}. Make sure this is the billing export with its original header row.`,
      400,
    );
  }
}

/**
 * Reads the uploaded billing CSV into typed rows and row-level errors.
 */
export const parseBillingCsv = (buffer: Buffer): ParsedBillingFile => {
  let records: Record<string, string>[] = [];
  try {
    records = parse(buffer, {
      columns: true,
      bom: true,
      trim: true,
      relax_column_count: true,
      skip_empty_lines: true,
    }) as Record<string, string>[];
  } catch (err) {
    throw new AppError(
      `The uploaded file could not be parsed as CSV: ${(err as Error).message}. Make sure this is the billing export with its original header row.`,
      400,
    );
  }

  if (records.length === 0) {
    throw new AppError("The uploaded CSV has a header row but no data rows.", 400);
  }

  const columnMap = buildColumnMap(Object.keys(records[0]));
  assertRequiredColumns(columnMap);

  const rows: ParsedBillingRow[] = [];
  const errors: BillingRowError[] = [];
  for (let i = 0; i < records.length; i += 1) {
    const recordRaw = records[i];
    const rowNumber = i + 2;
    const record: Partial<Record<SourceField, unknown>> = {};
    for (const [field, key] of columnMap) {
      record[field] = recordRaw[key];
    }

    const { row, errors: rowErrors } = buildBillingRow(
      record,
      rowNumber,
      csvConverters,
    );
    if (row) rows.push(row);
    errors.push(...rowErrors);
  }

  return { rows, errors, rowCount: records.length };
};

/**
 * Reads the uploaded billing workbook into typed rows and row-level errors.
 */
export const parseBillingXlsx = async (buffer: Buffer): Promise<ParsedBillingFile> => {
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
  const headerKeys: string[] = [];
  const columnIndexByField = new Map<SourceField, number>();
  headerRow.eachCell((cell, colNumber) => {
    const text = cellText(cell.value);
    if (!text) return;
    headerKeys.push(text);
    const header = text.toLowerCase();
    for (const [field, sourceName] of Object.entries(SOURCE_COLUMNS)) {
      if (sourceName.toLowerCase() === header) {
        columnIndexByField.set(field as SourceField, colNumber);
      }
    }
  });

  const rows: ParsedBillingRow[] = [];
  const errors: BillingRowError[] = [];
  let rowCount = 0;
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    if (row.actualCellCount === 0) continue;

    const record: Partial<Record<SourceField, unknown>> = {};
    for (const [field, colNumber] of columnIndexByField) {
      record[field] = row.getCell(colNumber).value;
    }

    rowCount += 1;
    const { row: parsedRow, errors: rowErrors } = buildBillingRow(
      record,
      rowNumber,
      xlsxConverters,
    );
    if (parsedRow) rows.push(parsedRow);
    errors.push(...rowErrors);
  }

  return { rows, errors, rowCount };
};

/**
 * Dispatches to the CSV or XLSX parser based on the uploaded filename.
 */
export const parseBillingFile = async (
  buffer: Buffer,
  filename: string,
): Promise<ParsedBillingFile> => {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".xlsx") return parseBillingXlsx(buffer);
  if (ext === ".csv") return parseBillingCsv(buffer);
  throw new AppError(
    "Only .xlsx and .csv billing files are accepted.",
    400,
  );
};
