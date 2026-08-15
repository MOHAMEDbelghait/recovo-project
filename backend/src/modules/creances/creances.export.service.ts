import type { Stream, Writable } from "node:stream";
import ExcelJS from "exceljs";
import { AppError } from "../../utils/AppError.js";
import { CreancesService } from "./creances.service.js";
import type { UserContext } from "../../utils/queryScoping.js";
import type { CreanceListItem, ExportCreancesQuery } from "./creances.types.js";

const EXPORT_BATCH_LIMIT = 500;

/**
 * Column descriptor for the CSV/XLSX export. `custcode` and `clientDisplayName`
 * are not direct fields on `CreanceListItem` anymore — they're reached through
 * the embedded `account` (custcode) and `account.client` (displayName) — so
 * they're handled as synthetic keys resolved in `resolveCell`.
 */
type CsvColumn =
  | { key: "custcode" | "clientDisplayName"; label: string }
  | { key: Exclude<keyof CreanceListItem, "account">; label: string };

const CSV_COLUMNS: CsvColumn[] = [
  { key: "custcode", label: "Custcode" },
  { key: "clientDisplayName", label: "Client" },
  { key: "amount", label: "Amount" },
  { key: "unpaidInvoiceCount", label: "Unpaid Invoices" },
  { key: "engagedAmount", label: "Engaged Amount" },
  { key: "status", label: "Status" },
  { key: "blacklistReason", label: "Blacklist Reason" },
  { key: "cardNum", label: "Card Number" },
  { key: "lastSyncedAt", label: "Last Synced" },
  { key: "createdAt", label: "Created" },
  { key: "updatedAt", label: "Updated" },
];

const escapeCsv = (value: unknown): string => {
  const text = value === null || value === undefined ? "" : String(value);
  const needsQuotes = /[",\n\r]/.test(text);
  const escaped = text.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
};

/**
 * Resolves a column value for one créance row. `custcode` and
 * `clientDisplayName` are pulled from the embedded account/client (they used
 * to be direct Creance columns / a direct client relation). `amount` and
 * `engagedAmount` are already fixed-point strings on `CreanceListItem` (the
 * service serializes them), so no decimal coercion is needed here.
 */
const resolveCell = (item: CreanceListItem, col: CsvColumn): unknown => {
  if (col.key === "custcode") return item.account.custcode;
  if (col.key === "clientDisplayName") return item.account.client.displayName;
  return item[col.key];
};

const formatCsvCell = (item: CreanceListItem, col: CsvColumn): unknown => {
  const value = resolveCell(item, col);
  if (value instanceof Date) return value.toISOString();
  return value;
};

const buildCsvRow = (item: CreanceListItem): string =>
  CSV_COLUMNS.map((col) => escapeCsv(formatCsvCell(item, col))).join(",") + "\n";

const writeCsv = async (
  user: UserContext,
  listQuery: Omit<ExportCreancesQuery, "format">,
  writable: Writable,
): Promise<void> => {
  writable.write(CSV_COLUMNS.map((c) => escapeCsv(c.label)).join(",") + "\n");

  let page = 1;
  while (true) {
    const { items } = await CreancesService.list(user, {
      ...listQuery,
      page,
      limit: EXPORT_BATCH_LIMIT,
    });
    if (items.length === 0) break;

    for (const item of items) {
      writable.write(buildCsvRow(item));
    }

    if (items.length < EXPORT_BATCH_LIMIT) break;
    page += 1;
  }

  writable.end();
};

const writeXlsx = async (
  user: UserContext,
  listQuery: Omit<ExportCreancesQuery, "format">,
  writable: Writable,
): Promise<void> => {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: writable as unknown as Stream,
    useStyles: false,
    useSharedStrings: false,
  });

  const worksheet = workbook.addWorksheet("Creances");
  worksheet.addRow(CSV_COLUMNS.map((c) => c.label)).commit();

  let page = 1;
  while (true) {
    const { items } = await CreancesService.list(user, {
      ...listQuery,
      page,
      limit: EXPORT_BATCH_LIMIT,
    });
    if (items.length === 0) break;

    for (const item of items) {
      // amount/engagedAmount are strings on CreanceListItem; parse to a number
      // so Excel stores them as numeric cells, not text.
      const values = CSV_COLUMNS.map((col) => {
        const value = resolveCell(item, col);
        if (value instanceof Date) return value;
        if (col.key === "amount" || col.key === "engagedAmount") {
          return value === null || value === undefined ? null : Number(value);
        }
        return value as unknown;
      });
      const row = worksheet.addRow(values);
      row.commit();
    }

    if (items.length < EXPORT_BATCH_LIMIT) break;
    page += 1;
  }

  await worksheet.commit();
  await workbook.commit();
};

const exportCreances = async (
  user: UserContext,
  query: ExportCreancesQuery,
  writable: Writable,
): Promise<void> => {
  const { format, ...listQuery } = query;

  if (format === "csv") {
    await writeCsv(user, listQuery, writable);
    return;
  }

  if (format === "xlsx") {
    await writeXlsx(user, listQuery, writable);
    return;
  }

  throw new AppError("Unsupported export format", 400);
};

export const CreancesExportService = { exportCreances };
