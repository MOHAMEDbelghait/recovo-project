import type { Stream, Writable } from "node:stream";
import ExcelJS from "exceljs";
import { AppError } from "../../utils/AppError.js";
import { CreancesService } from "./creances.service.js";
import type { UserContext } from "../../utils/queryScoping.js";
import type { CreanceListItem, ExportCreancesQuery } from "./creances.types.js";

export const EXPORT_BATCH_LIMIT = 500;

export type ExportColumn<T> = {
  key: string;
  label: string;
  resolve: (item: T) => unknown;
  numeric?: boolean;
};

export const escapeCsv = (value: unknown): string => {
  const text = value === null || value === undefined ? "" : String(value);
  const needsQuotes = /[",\n\r]/.test(text);
  const escaped = text.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
};

const formatCsvCell = <T>(item: T, col: ExportColumn<T>): unknown => {
  const value = col.resolve(item);
  if (value instanceof Date) return value.toISOString();
  return value;
};

const buildCsvRow = <T>(item: T, columns: ExportColumn<T>[]): string =>
  columns.map((col) => escapeCsv(formatCsvCell(item, col))).join(",") + "\n";

export const writeCsv = async <T>(
  columns: ExportColumn<T>[],
  fetchPage: (page: number, limit: number) => Promise<T[]>,
  writable: Writable,
): Promise<void> => {
  writable.write(columns.map((c) => escapeCsv(c.label)).join(",") + "\n");

  let page = 1;
  while (true) {
    const items = await fetchPage(page, EXPORT_BATCH_LIMIT);
    if (items.length === 0) break;

    for (const item of items) {
      writable.write(buildCsvRow(item, columns));
    }

    if (items.length < EXPORT_BATCH_LIMIT) break;
    page += 1;
  }

  writable.end();
};

export const writeXlsx = async <T>(
  columns: ExportColumn<T>[],
  fetchPage: (page: number, limit: number) => Promise<T[]>,
  writable: Writable,
): Promise<void> => {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: writable as unknown as Stream,
    useStyles: false,
    useSharedStrings: false,
  });

  const worksheet = workbook.addWorksheet("Export");
  worksheet.addRow(columns.map((c) => c.label)).commit();

  let page = 1;
  while (true) {
    const items = await fetchPage(page, EXPORT_BATCH_LIMIT);
    if (items.length === 0) break;

    for (const item of items) {
      const values = columns.map((col) => {
        const value = col.resolve(item);
        if (value instanceof Date) return value;
        if (col.numeric) {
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

const CSV_COLUMNS: ExportColumn<CreanceListItem>[] = [
  { key: "custcode", label: "Custcode", resolve: (item) => item.account.custcode },
  { key: "clientDisplayName", label: "Client", resolve: (item) => item.account.client.displayName },
  { key: "amount", label: "Amount", resolve: (item) => item.amount, numeric: true },
  { key: "unpaidInvoiceCount", label: "Unpaid Invoices", resolve: (item) => item.unpaidInvoiceCount },
  { key: "engagedAmount", label: "Engaged Amount", resolve: (item) => item.engagedAmount, numeric: true },
  { key: "originalTotal", label: "Original Total", resolve: (item) => item.originalTotal, numeric: true },
  { key: "paidAmount", label: "Paid", resolve: (item) => item.paidAmount, numeric: true },
  { key: "remainingAmount", label: "Remaining", resolve: (item) => item.remainingAmount, numeric: true },
  { key: "status", label: "Status", resolve: (item) => item.status },
  { key: "blacklistReason", label: "Blacklist Reason", resolve: (item) => item.blacklistReason },
  { key: "cardNum", label: "Card Number", resolve: (item) => item.cardNum },
  { key: "lastSyncedAt", label: "Last Synced", resolve: (item) => item.lastSyncedAt },
  { key: "createdAt", label: "Created", resolve: (item) => item.createdAt },
  { key: "updatedAt", label: "Updated", resolve: (item) => item.updatedAt },
];

const exportCreances = async (
  user: UserContext,
  query: ExportCreancesQuery,
  writable: Writable,
): Promise<void> => {
  const { format, ...listQuery } = query;

  const fetchPage = async (page: number, limit: number): Promise<CreanceListItem[]> => {
    const { items } = await CreancesService.list(user, { ...listQuery, page, limit });
    return items;
  };

  if (format === "csv") {
    await writeCsv(CSV_COLUMNS, fetchPage, writable);
    return;
  }

  if (format === "xlsx") {
    await writeXlsx(CSV_COLUMNS, fetchPage, writable);
    return;
  }

  throw new AppError("Unsupported export format", 400);
};

export const CreancesExportService = {
  exportCreances,
};
