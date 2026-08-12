import type { Stream, Writable } from "node:stream";
import ExcelJS from "exceljs";
import { AppError } from "../../utils/AppError.js";
import { CreancesService } from "./creances.service.js";
import type { UserContext } from "../../utils/queryScoping.js";
import type { CreanceListItem, ExportCreancesQuery } from "./creances.types.js";

const EXPORT_BATCH_LIMIT = 500;

type CsvColumn =
  | { key: "clientDisplayName"; label: string }
  | { key: keyof CreanceListItem; label: string };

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

const formatCell = (item: CreanceListItem, col: CsvColumn): unknown => {
  if (col.key === "clientDisplayName") return item.client.displayName;
  const value = item[col.key];
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && "toFixed" in value) {
    return (value as { toFixed: (n: number) => string }).toFixed(2);
  }
  return value;
};

const buildCsvRow = (item: CreanceListItem): string =>
  CSV_COLUMNS.map((col) => escapeCsv(formatCell(item, col))).join(",") + "\n";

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
      const values = CSV_COLUMNS.map((col) => {
        if (col.key === "clientDisplayName") return item.client.displayName;
        const value = item[col.key];
        if (value instanceof Date) return value;
        if (value && typeof value === "object" && "toNumber" in value) {
          return (value as { toNumber: () => number }).toNumber();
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
