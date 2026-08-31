import { parse } from "csv-parse/sync";
import { Decimal } from "decimal.js";
import { AppError } from "../../utils/AppError.js";
import type {
  ParsedPaymentFile,
  ParsedPaymentRow,
  PaymentRowError,
} from "./payment-import.types.js";

/**
 * Source columns we read, keyed by their exact header names in the IT
 * payment CSV (matched case-insensitively, same convention as the billing
 * import parser). Any other column in the file is ignored.
 */
export const PAYMENT_SOURCE_COLUMNS = {
  grandCompte: "grand_compte",
  accountName: "NOM_COMPTE",
  clientPhone: "msisdn_client",
  numSerie: "num_serie",
  paymentDate: "date_payment",
  wos: "wos",
  codCaisse: "cod_caisse",
  numDoc: "num_doc",
  paymentMethodRaw: "libelle",
  stampAmount: "mnt_timbre",
  product: "Produit",
  situation: "Situation",
  amount: "montant_payer",
} as const;

type PaymentSourceField = keyof typeof PAYMENT_SOURCE_COLUMNS;

// Without these three nothing can be imported — the rest may be legitimately
// empty on individual rows. `grand_compte` is the account link key,
// `date_payment` is the transaction date, `montant_payer` is the amount.
const REQUIRED_COLUMNS: PaymentSourceField[] = [
  "grandCompte",
  "paymentDate",
  "amount",
];

/**
 * IT payment file naming convention:
 *   FI119_TRAITE_POS_[YYYYMMDD].csv
 *
 * The date portion must be a real calendar date. The extracted date is
 * returned as a UTC-midnight Date so it is timezone-stable (same convention
 * as dateOnlyTransformer).
 */
const FILENAME_PATTERN = /^FI119_TRAITE_POS_(\d{8})\.csv$/;

/**
 * Validates a payment CSV filename and extracts the business date.
 *
 * @returns the calendar date encoded in the filename (UTC midnight)
 * @throws AppError(400) if the filename does not match the convention or
 *   the date portion is not a real calendar date.
 */
export const validatePaymentFilename = (filename: string): Date => {
  const match = FILENAME_PATTERN.exec(filename);
  if (!match) {
    throw new AppError(
      `Filename "${filename}" does not match the expected IT payment file format FI119_TRAITE_POS_YYYYMMDD.csv (e.g. FI119_TRAITE_POS_20260823.csv).`,
      400,
    );
  }

  const datePart = match[1];
  const year = Number(datePart.slice(0, 4));
  const month = Number(datePart.slice(4, 6));
  const day = Number(datePart.slice(6, 8));

  // Validate calendar reality — Number(datePart) alone doesn't catch
  // 20261399 (month 13, day 99) because the regex only checks digits.
  // Constructing a Date and round-tripping catches invalid dates because
  // JS Date silently rolls over (e.g. month 13 → next year's month 1).
  const constructed = new Date(Date.UTC(year, month - 1, day));
  if (
    constructed.getUTCFullYear() !== year ||
    constructed.getUTCMonth() !== month - 1 ||
    constructed.getUTCDate() !== day
  ) {
    throw new AppError(
      `Filename "${filename}" contains an invalid calendar date ${datePart.slice(0, 4)}-${datePart.slice(4, 6)}-${datePart.slice(6, 8)}.`,
      400,
    );
  }

  return constructed;
};

/**
 * Normalizes a raw string cell: trims surrounding whitespace and converts
 * empty strings to null. Preserves leading zeros and internal content
 * exactly (rule 10).
 */
const normalizeString = (raw: string | undefined | null): string | null => {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  return trimmed === "" ? null : trimmed;
};

/**
 * Parses a monetary value into a Decimal. Accepts common European formats:
 *   1500, 1500.00, 125.50, "1 234.56" (spaces stripped), "1.234,56" (EU)
 *
 * @throws if the value is not a valid number — never silently converts to
 *   zero (rule 5/6).
 */
const parseDecimal = (raw: string, field: string): Decimal => {
  // Strip whitespace (including non-breaking spaces common in exports)
  // and normalize European decimal comma to dot.
  let cleaned = raw.replace(/\s/g, "").replace(/\u00A0/g, "");

  // European format: 1.234,56 → 1234.56 (dot as thousands sep, comma as decimal)
  // Detect: if both present and comma is last → swap roles
  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  if (lastComma > lastDot && lastComma !== -1) {
    // Comma is the decimal separator — remove dots (thousands), replace comma
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (lastComma !== -1 && lastDot === -1) {
    // Only a comma — treat as decimal separator
    cleaned = cleaned.replace(",", ".");
  }

  try {
    const decimal = new Decimal(cleaned);
    if (!decimal.isFinite()) {
      throw new Error("not finite");
    }
    return decimal;
  } catch {
    throw new Error(
      `Field "${field}" holds an invalid monetary value: "${raw}"`,
    );
  }
};

/**
 * Parses a payment date from the CSV. The IT payment file's date format is
 * not yet confirmed by the source team, so the parser accepts the three
 * most common formats and normalizes to a UTC-midnight Date:
 *
 *   DD/MM/YYYY  (French/Algerian convention — most likely for this source)
 *   YYYY-MM-DD  (ISO 8601)
 *   DD-MM-YYYY  (variant with dashes)
 *
 * The returned Date is pinned to UTC midnight so the calendar day does not
 * shift with server timezone (same convention as dateOnlyTransformer).
 *
 * ⚠️ SOURCE AMBIGUITY: If the source uses an unambiguous format (e.g.
 * YYYYMMDD with no separators), update this function and the tests. The
 * current multi-format approach is intentionally permissive until the IT
 * team confirms the exact format.
 */
const parsePaymentDate = (raw: string, field: string): Date => {
  const trimmed = raw.trim();

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return validateCalendarDate(day, month, year, raw, field);
  }

  // DD/MM/YY or DD-MM-YY — two-digit year pivot at 2050 (e.g. 26 → 2026, 99 → 1999)
  const dmyShortMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/.exec(trimmed);
  if (dmyShortMatch) {
    const day = Number(dmyShortMatch[1]);
    const month = Number(dmyShortMatch[2]);
    const shortYear = Number(dmyShortMatch[3]);
    const year = shortYear >= 50 ? 1900 + shortYear : 2000 + shortYear;
    return validateCalendarDate(day, month, year, raw, field);
  }

  // YYYY-MM-DD (ISO)
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return validateCalendarDate(day, month, year, raw, field);
  }

  // YYYYMMDD (no separators — compact ISO)
  const compactMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (compactMatch) {
    const year = Number(compactMatch[1]);
    const month = Number(compactMatch[2]);
    const day = Number(compactMatch[3]);
    return validateCalendarDate(day, month, year, raw, field);
  }

  throw new Error(
    `Field "${field}" holds an unparseable date: "${raw}". Expected DD/MM/YYYY, YYYY-MM-DD, or YYYYMMDD.`,
  );
};

const validateCalendarDate = (
  day: number,
  month: number,
  year: number,
  raw: string,
  field: string,
): Date => {
  const constructed = new Date(Date.UTC(year, month - 1, day));
  if (
    constructed.getUTCFullYear() !== year ||
    constructed.getUTCMonth() !== month - 1 ||
    constructed.getUTCDate() !== day
  ) {
    throw new Error(
      `Field "${field}" holds an invalid calendar date: "${raw}"`,
    );
  }
  return constructed;
};

/**
 * Parses the uploaded IT payment CSV into validated, typed rows.
 *
 * File-level errors (invalid filename, missing required header, malformed
 * CSV structure) are thrown as AppError(400) — the file is rejected as a
 * whole.
 *
 * Row-level errors (missing grand_compte, invalid amount, invalid date) are
 * collected in `errors` on the returned ParsedPaymentFile. Valid rows are
 * returned in `rows`. The caller decides whether to proceed with valid rows
 * or reject the file based on the error count.
 *
 * NO deduplication is performed — multiple rows with the same grand_compte
 * are legitimate separate payment transactions (business rule 6).
 *
 * NO database writes are performed — this function is pure parsing.
 */
export const parsePaymentCsv = (
  csvContent: Buffer | string,
  filename: string,
): ParsedPaymentFile => {
  // Step 1: validate filename and extract fileDate (throws on failure)
  const fileDate = validatePaymentFilename(filename);

  // Step 2: parse CSV structure
  let records: Record<string, string>[] = [];
  try {
    records = parse(csvContent, {
      columns: true,       // first row is header → object output
      bom: true,           // strip UTF-8 BOM if present
      trim: true,          // trim surrounding whitespace on every field
      relax_column_count: true, // tolerate trailing empty columns
      skip_empty_lines: true,
    }) as Record<string, string>[];
  } catch (err) {
    throw new AppError(
      `The uploaded file could not be parsed as CSV: ${(err as Error).message}. Make sure this is the IT payment export FI119_TRAITE_POS_YYYYMMDD.csv with its original header row.`,
      400,
    );
  }

  if (records.length === 0) {
    throw new AppError(
      "The uploaded payment CSV has a header row but no data rows.",
      400,
    );
  }

  // Step 3: validate header — build a case-insensitive column lookup
  const headerKeys = Object.keys(records[0]);
  const columnIndexByField = new Map<PaymentSourceField, string>();
  for (const [field, sourceName] of Object.entries(PAYMENT_SOURCE_COLUMNS)) {
    const found = headerKeys.find(
      (key) => key.toLowerCase() === sourceName.toLowerCase(),
    );
    if (found) {
      columnIndexByField.set(field as PaymentSourceField, found);
    }
  }

  const missing = REQUIRED_COLUMNS.filter(
    (field) => !columnIndexByField.has(field),
  );
  if (missing.length > 0) {
    const names = missing
      .map((field) => PAYMENT_SOURCE_COLUMNS[field])
      .join(", ");
    throw new AppError(
      `The uploaded payment CSV is missing required column(s): ${names}. Make sure this is the IT payment export with its original header row.`,
      400,
    );
  }

  // Step 4: validate and normalize each row
  const rows: ParsedPaymentRow[] = [];
  const errors: PaymentRowError[] = [];

  // csv-parse with columns:true strips the header, so records[0] is the
  // first data row. The row number in the CSV is index + 2 (header is row 1).
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    const rowNumber = i + 2;
    const rowErrors: PaymentRowError[] = [];

    const get = (field: PaymentSourceField): string | null => {
      const key = columnIndexByField.get(field);
      if (!key) return null;
      return normalizeString(record[key]);
    };

    // --- grand_compte (required, string identifier) ---
    const grandCompte = get("grandCompte");
    if (grandCompte === null) {
      rowErrors.push({
        row: rowNumber,
        field: PAYMENT_SOURCE_COLUMNS.grandCompte,
        reason: "grand_compte is required and must not be empty",
      });
    }

    // --- montant_payer (required, Decimal) ---
    const amountRaw = get("amount");
    if (amountRaw === null) {
      rowErrors.push({
        row: rowNumber,
        field: PAYMENT_SOURCE_COLUMNS.amount,
        reason: "montant_payer is required and must not be empty",
      });
    } else {
      try {
        parseDecimal(amountRaw, PAYMENT_SOURCE_COLUMNS.amount);
      } catch (err) {
        rowErrors.push({
          row: rowNumber,
          field: PAYMENT_SOURCE_COLUMNS.amount,
          reason: (err as Error).message,
        });
      }
    }

    // --- date_payment (required, Date) ---
    const dateRaw = get("paymentDate");
    if (dateRaw === null) {
      rowErrors.push({
        row: rowNumber,
        field: PAYMENT_SOURCE_COLUMNS.paymentDate,
        reason: "date_payment is required and must not be empty",
      });
    } else {
      try {
        parsePaymentDate(dateRaw, PAYMENT_SOURCE_COLUMNS.paymentDate);
      } catch (err) {
        rowErrors.push({
          row: rowNumber,
          field: PAYMENT_SOURCE_COLUMNS.paymentDate,
          reason: (err as Error).message,
        });
      }
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      continue;
    }

    // All required fields validated — build the typed row.
    // Re-parse the validated fields (cheap, and keeps the error path clean).
    const amount = parseDecimal(amountRaw!, PAYMENT_SOURCE_COLUMNS.amount);
    const paymentDate = parsePaymentDate(
      dateRaw!,
      PAYMENT_SOURCE_COLUMNS.paymentDate,
    );

    // Optional fields — normalize but don't validate beyond trimming/nulling.
    const stampRaw = get("stampAmount");
    let stampAmount: Decimal | null = null;
    if (stampRaw !== null) {
      try {
        stampAmount = parseDecimal(stampRaw, PAYMENT_SOURCE_COLUMNS.stampAmount);
      } catch (err) {
        // Stamp amount is optional — if present but invalid, report as error
        // but don't discard the whole row (the payment itself is valid).
        errors.push({
          row: rowNumber,
          field: PAYMENT_SOURCE_COLUMNS.stampAmount,
          reason: (err as Error).message,
        });
      }
    }

    rows.push({
      rowNumber,
      grandCompte: grandCompte!,
      accountName: get("accountName"),
      clientPhone: get("clientPhone"),
      numSerie: get("numSerie"),
      paymentDate,
      wos: get("wos"),
      codCaisse: get("codCaisse"),
      numDoc: get("numDoc"),
      paymentMethodRaw: get("paymentMethodRaw"),
      stampAmount,
      product: get("product"),
      situation: get("situation"),
      amount,
    });
  }

  return {
    filename,
    fileDate,
    rows,
    errors,
    rowCount: records.length,
  };
};
