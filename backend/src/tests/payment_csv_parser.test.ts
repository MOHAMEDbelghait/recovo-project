import { describe, test, expect, vi } from "vitest";
import { Decimal } from "decimal.js";
import {
  parsePaymentCsv,
  validatePaymentFilename,
} from "../modules/payment-import/payment-import.parser.js";
import { AppError } from "../utils/AppError.js";

// Ensure the parser never touches the database — spy on the data source
// so any accidental import would surface as a call.
vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
    transaction: vi.fn(),
  },
}));

vi.mock("../utils/auditLogger.js", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

/**
 * Builds a minimal valid payment CSV string with the full source header.
 * Each row is a tab-free, comma-separated line. Override cells per-row
 * via the `rows` argument (array of partial records).
 */
const buildCsv = (rows: Record<string, string>[]): string => {
  const header = [
    "grand_compte",
    "NOM_COMPTE",
    "msisdn_client",
    "num_serie",
    "date_payment",
    "wos",
    "cod_caisse",
    "num_doc",
    "libelle",
    "mnt_timbre",
    "Produit",
    "Situation",
    "montant_payer",
  ].join(",");

  const lines = rows.map((row) =>
    [
      row.grand_compte ?? "",
      row.NOM_COMPTE ?? "",
      row.msisdn_client ?? "",
      row.num_serie ?? "",
      row.date_payment ?? "",
      row.wos ?? "",
      row.cod_caisse ?? "",
      row.num_doc ?? "",
      row.libelle ?? "",
      row.mnt_timbre ?? "",
      row.Produit ?? "",
      row.Situation ?? "",
      row.montant_payer ?? "",
    ].join(","),
  );

  return [header, ...lines].join("\n");
};

const validRow = (overrides: Partial<Record<string, string>> = {}): Record<string, string> => ({
  grand_compte: "CUST001",
  NOM_COMPTE: "BENALI KARIM",
  msisdn_client: "213555123456",
  num_serie: "SER-001",
  date_payment: "23/08/2026",
  wos: "0",
  cod_caisse: "C01",
  num_doc: "00742",
  libelle: "ESPECES",
  mnt_timbre: "50",
  Produit: "GSM",
  Situation: "PAYE",
  montant_payer: "1500.00",
  ...overrides,
});

describe("Payment CSV parser — filename validation", () => {
  test("valid filename is accepted and returns the correct date", () => {
    const date = validatePaymentFilename("FI119_TRAITE_POS_20260823.csv");
    expect(date).toBeInstanceOf(Date);
    expect(date.toISOString()).toBe("2026-08-23T00:00:00.000Z");
  });

  test("another valid filename with a different date", () => {
    const date = validatePaymentFilename("FI119_TRAITE_POS_20260824.csv");
    expect(date.toISOString()).toBe("2026-08-24T00:00:00.000Z");
  });

  test("invalid calendar date in filename is rejected (month 13)", () => {
    expect(() => validatePaymentFilename("FI119_TRAITE_POS_20261399.csv")).toThrow(
      AppError,
    );
    expect(() => validatePaymentFilename("FI119_TRAITE_POS_20261301.csv")).toThrow(
      /invalid calendar date/,
    );
  });

  test("invalid calendar date in filename is rejected (day 32)", () => {
    expect(() => validatePaymentFilename("FI119_TRAITE_POS_20260132.csv")).toThrow(
      /invalid calendar date/,
    );
  });

  test("invalid calendar date in filename is rejected (month 02 day 30)", () => {
    expect(() => validatePaymentFilename("FI119_TRAITE_POS_20260230.csv")).toThrow(
      /invalid calendar date/,
    );
  });

  test("filename with too few date digits is rejected", () => {
    expect(() => validatePaymentFilename("FI119_TRAITE_POS_202608.csv")).toThrow(
      /does not match/,
    );
  });

  test("filename with dashes in the date is rejected", () => {
    expect(() =>
      validatePaymentFilename("FI119_TRAITE_POS_2026-08-23.csv"),
    ).toThrow(/does not match/);
  });

  test("filename with wrong prefix is rejected", () => {
    expect(() => validatePaymentFilename("payments.csv")).toThrow(/does not match/);
    expect(() => validatePaymentFilename("FI120_TRAITE_POS_20260823.csv")).toThrow(
      /does not match/,
    );
  });

  test("filename with wrong extension is rejected", () => {
    expect(() => validatePaymentFilename("FI119_TRAITE_POS_20260823.xlsx")).toThrow(
      /does not match/,
    );
  });

  test("filename AppError has 400 status code", () => {
    try {
      validatePaymentFilename("bad.csv");
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(400);
    }
  });
});

describe("Payment CSV parser — header validation", () => {
  test("valid CSV header is accepted", () => {
    const csv = buildCsv([validRow()]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");
    expect(result.rows).toHaveLength(1);
    expect(result.errors).toHaveLength(0);
  });

  test("missing required header grand_compte is rejected", () => {
    const header = [
      "NOM_COMPTE",
      "msisdn_client",
      "num_serie",
      "date_payment",
      "wos",
      "cod_caisse",
      "num_doc",
      "libelle",
      "mnt_timbre",
      "Produit",
      "Situation",
      "montant_payer",
    ].join(",");
    const csv = `${header}\nBENALI KARIM,,,SER-001,23/08/2026,0,C01,00742,ESPECES,50,GSM,PAYE,1500.00`;

    expect(() => parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv")).toThrow(
      /missing required column.*grand_compte/,
    );
  });

  test("missing required header montant_payer is rejected", () => {
    const header = [
      "grand_compte",
      "NOM_COMPTE",
      "msisdn_client",
      "num_serie",
      "date_payment",
      "wos",
      "cod_caisse",
      "num_doc",
      "libelle",
      "mnt_timbre",
      "Produit",
      "Situation",
    ].join(",");
    const csv = `${header}\nCUST001,BENALI KARIM,213555123456,SER-001,23/08/2026,0,C01,00742,ESPECES,50,GSM,PAYE`;

    expect(() => parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv")).toThrow(
      /missing required column.*montant_payer/,
    );
  });

  test("missing required header date_payment is rejected", () => {
    const header = [
      "grand_compte",
      "NOM_COMPTE",
      "msisdn_client",
      "num_serie",
      "wos",
      "cod_caisse",
      "num_doc",
      "libelle",
      "mnt_timbre",
      "Produit",
      "Situation",
      "montant_payer",
    ].join(",");
    const csv = `${header}\nCUST001,BENALI KARIM,213555123456,SER-001,0,C01,00742,ESPECES,50,GSM,PAYE,1500.00`;

    expect(() => parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv")).toThrow(
      /missing required column.*date_payment/,
    );
  });

  test("header matching is case-insensitive (matches billing import convention)", () => {
    // Use the buildCsv helper with mixed-case source column names by
    // constructing a CSV where the header uses different casing than the
    // canonical source names. The parser must match case-insensitively.
    const header = [
      "GRAND_COMPTE",
      "nom_compte",
      "msisdn_client",
      "num_serie",
      "DATE_PAYMENT",
      "wos",
      "cod_caisse",
      "num_doc",
      "libelle",
      "mnt_timbre",
      "Produit",
      "Situation",
      "MONTANT_PAYER",
    ].join(",");
    const dataRow = [
      "CUST001",
      "",
      "",
      "",
      "23/08/2026",
      "",
      "",
      "",
      "",
      "50",
      "",
      "",
      "1500.00",
    ].join(",");
    const csv = `${header}\n${dataRow}`;

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.grandCompte).toBe("CUST001");
    expect(result.rows[0]!.amount.toFixed(2)).toBe("1500.00");
  });

  test("header with extra unknown columns is accepted (extras ignored)", () => {
    const csv = `grand_compte,date_payment,montant_payer,extra_col\nCUST001,23/08/2026,1500.00,hello`;
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");
    expect(result.rows).toHaveLength(1);
  });
});

describe("Payment CSV parser — row validation", () => {
  test("valid payment row parses successfully", () => {
    const csv = buildCsv([validRow()]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    const row = result.rows[0]!;
    expect(row.grandCompte).toBe("CUST001");
    expect(row.accountName).toBe("BENALI KARIM");
    expect(row.clientPhone).toBe("213555123456");
    expect(row.numSerie).toBe("SER-001");
    expect(row.paymentDate).toBeInstanceOf(Date);
    expect(row.paymentDate.toISOString()).toBe("2026-08-23T00:00:00.000Z");
    expect(row.codCaisse).toBe("C01");
    expect(row.numDoc).toBe("00742");
    expect(row.paymentMethodRaw).toBe("ESPECES");
    expect(row.amount).toBeInstanceOf(Decimal);
    expect(row.amount.toFixed(2)).toBe("1500.00");
    expect(row.stampAmount!.toFixed(2)).toBe("50.00");
    expect(row.product).toBe("GSM");
    expect(row.situation).toBe("PAYE");
  });

  test("multiple rows with the same grand_compte are all preserved (no dedup)", () => {
    const csv = buildCsv([
      validRow({ num_doc: "001", montant_payer: "1000.00" }),
      validRow({ num_doc: "002", montant_payer: "2000.00" }),
      validRow({ num_doc: "003", montant_payer: "3000.00" }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(3);
    expect(result.errors).toHaveLength(0);
    // All three have the same grand_compte
    expect(result.rows.every((r) => r.grandCompte === "CUST001")).toBe(true);
    // But different num_doc and amounts
    expect(result.rows[0]!.numDoc).toBe("001");
    expect(result.rows[1]!.numDoc).toBe("002");
    expect(result.rows[2]!.numDoc).toBe("003");
    expect(result.rows[0]!.amount.toFixed(2)).toBe("1000.00");
    expect(result.rows[1]!.amount.toFixed(2)).toBe("2000.00");
    expect(result.rows[2]!.amount.toFixed(2)).toBe("3000.00");
  });

  test("grand_compte remains a string (not parsed as number)", () => {
    const csv = buildCsv([validRow({ grand_compte: "00012345" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows[0]!.grandCompte).toBe("00012345");
    expect(typeof result.rows[0]!.grandCompte).toBe("string");
  });

  test("leading zeros in num_doc are preserved", () => {
    const csv = buildCsv([validRow({ num_doc: "00742" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows[0]!.numDoc).toBe("00742");
  });

  test("leading zeros in grand_compte are preserved", () => {
    const csv = buildCsv([validRow({ grand_compte: "000CUST001" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows[0]!.grandCompte).toBe("000CUST001");
  });

  test("valid decimal payment amounts parse correctly (integer, 2dp, fractional)", () => {
    const csv = buildCsv([
      validRow({ num_doc: "1", montant_payer: "1500" }),
      validRow({ num_doc: "2", montant_payer: "1500.00" }),
      validRow({ num_doc: "3", montant_payer: "125.50" }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(3);
    expect(result.rows[0]!.amount.toFixed(2)).toBe("1500.00");
    expect(result.rows[1]!.amount.toFixed(2)).toBe("1500.00");
    expect(result.rows[2]!.amount.toFixed(2)).toBe("125.50");
  });

  test("European decimal format (comma as decimal separator) parses correctly when quoted", () => {
    // In CSV, a value containing the delimiter (comma) must be quoted.
    // csv-parse preserves the comma inside quotes, then parseDecimal
    // normalizes it to a dot.
    const csv = 'grand_compte,date_payment,montant_payer\nCUST001,23/08/2026,"125,50"';
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.amount.toFixed(2)).toBe("125.50");
  });

  test("European thousands format (1.234,56) parses correctly when quoted", () => {
    const csv = 'grand_compte,date_payment,montant_payer\nCUST001,23/08/2026,"1.234,56"';
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.amount.toFixed(2)).toBe("1234.56");
  });

  test("invalid payment amount is reported as a row error", () => {
    const csv = buildCsv([validRow({ montant_payer: "abc" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.row).toBe(2);
    expect(result.errors[0]!.field).toBe("montant_payer");
    expect(result.errors[0]!.reason).toContain("invalid monetary value");
  });

  test("empty payment amount is reported as a row error", () => {
    const csv = buildCsv([validRow({ montant_payer: "" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.field).toBe("montant_payer");
    expect(result.errors[0]!.reason).toContain("required");
  });

  test("valid payment date parses correctly (DD/MM/YYYY format)", () => {
    const csv = buildCsv([validRow({ date_payment: "15/03/2026" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.paymentDate.toISOString()).toBe("2026-03-15T00:00:00.000Z");
  });

  test("valid payment date in ISO format (YYYY-MM-DD) parses correctly", () => {
    const csv = buildCsv([validRow({ date_payment: "2026-03-15" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.paymentDate.toISOString()).toBe("2026-03-15T00:00:00.000Z");
  });

  test("valid payment date in compact format (YYYYMMDD) parses correctly", () => {
    const csv = buildCsv([validRow({ date_payment: "20260315" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.paymentDate.toISOString()).toBe("2026-03-15T00:00:00.000Z");
  });

  test("invalid payment date (month 13) is reported as a row error", () => {
    // 15/13/2026 in DD/MM/YYYY = day 15, month 13 — invalid
    const csv = buildCsv([validRow({ date_payment: "15/13/2026" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.field).toBe("date_payment");
    expect(result.errors[0]!.reason).toContain("invalid calendar date");
  });

  test("invalid payment date (day 32) is reported as a row error", () => {
    const csv = buildCsv([validRow({ date_payment: "32/01/2026" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.field).toBe("date_payment");
  });

  test("unparseable payment date is reported as a row error", () => {
    const csv = buildCsv([validRow({ date_payment: "not-a-date" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.field).toBe("date_payment");
    expect(result.errors[0]!.reason).toContain("unparseable date");
  });

  test("missing grand_compte is reported as a row error", () => {
    const csv = buildCsv([validRow({ grand_compte: "" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.field).toBe("grand_compte");
    expect(result.errors[0]!.reason).toContain("required");
  });

  test("optional empty fields normalize to null consistently", () => {
    const csv = buildCsv([
      validRow({
        NOM_COMPTE: "",
        msisdn_client: "",
        num_serie: "",
        wos: "",
        cod_caisse: "",
        num_doc: "",
        libelle: "",
        mnt_timbre: "",
        Produit: "",
        Situation: "",
      }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    const row = result.rows[0]!;
    expect(row.accountName).toBeNull();
    expect(row.clientPhone).toBeNull();
    expect(row.numSerie).toBeNull();
    expect(row.wos).toBeNull();
    expect(row.codCaisse).toBeNull();
    expect(row.numDoc).toBeNull();
    expect(row.paymentMethodRaw).toBeNull();
    expect(row.stampAmount).toBeNull();
    expect(row.product).toBeNull();
    expect(row.situation).toBeNull();
  });

  test("optional fields with only whitespace normalize to null", () => {
    const csv = buildCsv([
      validRow({
        NOM_COMPTE: "   ",
        num_serie: "  ",
        cod_caisse: "\t",
      }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.accountName).toBeNull();
    expect(result.rows[0]!.numSerie).toBeNull();
    expect(result.rows[0]!.codCaisse).toBeNull();
  });

  test("row with multiple errors reports all of them", () => {
    const csv = buildCsv([
      validRow({ grand_compte: "", montant_payer: "abc", date_payment: "bad" }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(3);
    const fields = result.errors.map((e) => e.field);
    expect(fields).toContain("grand_compte");
    expect(fields).toContain("montant_payer");
    expect(fields).toContain("date_payment");
  });

  test("valid rows are returned alongside invalid rows (no abort on first error)", () => {
    const csv = buildCsv([
      validRow({ num_doc: "001", montant_payer: "1000.00" }),
      validRow({ num_doc: "002", montant_payer: "bad" }),
      validRow({ num_doc: "003", montant_payer: "3000.00" }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.row).toBe(3); // row 3 in the CSV (1-based, header is row 1)
    expect(result.rows[0]!.numDoc).toBe("001");
    expect(result.rows[1]!.numDoc).toBe("003");
  });
});

describe("Payment CSV parser — file-level errors", () => {
  test("malformed CSV produces a clear file-level error", () => {
    // Unbalanced quote — csv-parse will reject this
    const badCsv = 'grand_compte,date_payment,montant_payer\n"CUST001,23/08/2026,1500.00';

    expect(() => parsePaymentCsv(badCsv, "FI119_TRAITE_POS_20260823.csv")).toThrow(
      AppError,
    );
    try {
      parsePaymentCsv(badCsv, "FI119_TRAITE_POS_20260823.csv");
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(400);
      expect((err as AppError).message).toContain("could not be parsed as CSV");
    }
  });

  test("CSV with header but no data rows is rejected", () => {
    const csv = "grand_compte,date_payment,montant_payer";

    expect(() => parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv")).toThrow(
      /no data rows/,
    );
  });

  test("invalid filename rejects the file before any row parsing", () => {
    const csv = buildCsv([validRow()]);

    expect(() => parsePaymentCsv(csv, "bad_filename.csv")).toThrow(
      /does not match/,
    );
  });

  test("UTF-8 BOM is stripped and parsing succeeds", () => {
    const csv = "\uFEFF" + buildCsv([validRow()]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.grandCompte).toBe("CUST001");
  });
});

describe("Payment CSV parser — no deduplication", () => {
  test("10 rows with the same grand_compte are all preserved", () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      validRow({
        num_doc: String(i + 1).padStart(3, "0"),
        montant_payer: `${(i + 1) * 100}.00`,
        date_payment: "23/08/2026",
      }),
    );
    const csv = buildCsv(rows);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(10);
    expect(result.errors).toHaveLength(0);
    expect(result.rows.every((r) => r.grandCompte === "CUST001")).toBe(true);
    // Each row has a unique num_doc
    const numDocs = result.rows.map((r) => r.numDoc);
    expect(new Set(numDocs).size).toBe(10);
  });

  test("rows with same grand_compte AND same amount AND same date are all preserved", () => {
    // Even a composite key of (custcode, amount, date) does NOT trigger
    // deduplication — these could be legitimate identical payments.
    const csv = buildCsv([
      validRow({ num_doc: "001", montant_payer: "500.00", date_payment: "23/08/2026" }),
      validRow({ num_doc: "002", montant_payer: "500.00", date_payment: "23/08/2026" }),
      validRow({ num_doc: "003", montant_payer: "500.00", date_payment: "23/08/2026" }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rows).toHaveLength(3);
  });
});

describe("Payment CSV parser — result structure", () => {
  test("ParsedPaymentFile has filename, fileDate, rows, errors, rowCount", () => {
    const csv = buildCsv([validRow(), validRow({ num_doc: "002" })]);
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.filename).toBe("FI119_TRAITE_POS_20260823.csv");
    expect(result.fileDate).toBeInstanceOf(Date);
    expect(result.fileDate.toISOString()).toBe("2026-08-23T00:00:00.000Z");
    expect(result.rows).toHaveLength(2);
    expect(result.errors).toHaveLength(0);
    expect(result.rowCount).toBe(2);
  });

  test("rowCount counts all data rows (valid + invalid)", () => {
    const csv = buildCsv([
      validRow({ montant_payer: "1000.00" }),
      validRow({ montant_payer: "bad" }),
      validRow({ montant_payer: "2000.00" }),
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.rowCount).toBe(3);
    expect(result.rows).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
  });

  test("row numbers in errors are 1-based CSV row numbers (header = row 1)", () => {
    const csv = buildCsv([
      validRow({ num_doc: "001", montant_payer: "1000.00" }), // CSV row 2 — valid
      validRow({ num_doc: "002", montant_payer: "bad" }),     // CSV row 3 — invalid
    ]);

    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.row).toBe(3);
  });
});

describe("Payment CSV parser — no database writes", () => {
  test("parser does not access AppDataSource.getRepository", async () => {
    const { AppDataSource } = await import("../config/data-source.js");
    vi.mocked(AppDataSource.getRepository).mockClear();

    const csv = buildCsv([validRow()]);
    parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(AppDataSource.getRepository).not.toHaveBeenCalled();
  });

  test("parser does not access AppDataSource.transaction", async () => {
    const { AppDataSource } = await import("../config/data-source.js");
    vi.mocked(AppDataSource.transaction).mockClear();

    const csv = buildCsv([validRow()]);
    parsePaymentCsv(csv, "FI119_TRAITE_POS_20260823.csv");

    expect(AppDataSource.transaction).not.toHaveBeenCalled();
  });
});

describe("Payment CSV parser — two-digit year support", () => {
  test("DD/MM/YY dates and quoted comma decimals parse correctly", () => {
    const csv = `grand_compte,NOM_COMPTE,msisdn_client,num_serie,date_payment,wos,cod_caisse,num_doc,libelle,mnt_timbre,Produit,Situation,montant_payer
1.123456,Test Account,0512345678,89213030196001338908F,23/08/26,WOS Test,401,750801,VIREMENT,800,REGTF,I,80000
1.123456,Test Account,0587654321,89213030654235116155F,24/08/26,WOS Test,609,277371,CHEQUE,140,REGTF,I,"14032,26"`;
    const result = parsePaymentCsv(csv, "FI119_TRAITE_POS_20260827.csv");
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].paymentDate.toISOString()).toBe("2026-08-23T00:00:00.000Z");
    expect(result.rows[1].paymentDate.toISOString()).toBe("2026-08-24T00:00:00.000Z");
    expect(result.rows[1].amount.toString()).toBe("14032.26");
    expect(result.errors).toHaveLength(0);
  });
});
