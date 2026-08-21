import { useEffect, useState } from "react";
import type { ColumnVisibilityState, ColumnSizingState } from "@tanstack/react-table";

export interface ColumnPrefs {
  columnOrder: string[];
  columnVisibility: ColumnVisibilityState;
  columnSizing: ColumnSizingState;
}

const storageKey = (username: string, tableId: string) => `columnPrefs:${username}:${tableId}`;

const normalizePrefs = (value: unknown, defaults: ColumnPrefs): ColumnPrefs | null => {
  if (!value || typeof value !== "object") return null;
  const parsed = value as Partial<ColumnPrefs>;
  return {
    columnOrder: Array.isArray(parsed.columnOrder) && parsed.columnOrder.length ? parsed.columnOrder : defaults.columnOrder,
    columnVisibility: parsed.columnVisibility ?? defaults.columnVisibility,
    columnSizing: { ...defaults.columnSizing, ...parsed.columnSizing },
  };
};

const readPrefs = (username: string, tableId: string, defaults: ColumnPrefs): ColumnPrefs => {
  if (typeof window === "undefined") return defaults;
  const raw = window.localStorage.getItem(storageKey(username, tableId));
  if (!raw) return defaults;
  try { return normalizePrefs(JSON.parse(raw), defaults) ?? defaults; } catch { return defaults; }
};

/** Column preferences are local to this browser; the backend no longer stores user preferences. */
export const useColumnPrefs = (username: string, tableId: string, defaults: ColumnPrefs) => {
  const [prefs, setPrefs] = useState<ColumnPrefs>(() => readPrefs(username, tableId, defaults));

  useEffect(() => {
    window.localStorage.setItem(storageKey(username, tableId), JSON.stringify(prefs));
  }, [prefs, username, tableId]);

  const setColumnOrder = (columnOrder: string[]) => setPrefs((previous) => ({ ...previous, columnOrder }));
  const setColumnVisibility = (columnVisibility: ColumnVisibilityState | ((previous: ColumnVisibilityState) => ColumnVisibilityState)) => setPrefs((previous) => ({ ...previous, columnVisibility: typeof columnVisibility === "function" ? columnVisibility(previous.columnVisibility) : columnVisibility }));
  const setColumnSizing = (columnSizing: ColumnSizingState | ((previous: ColumnSizingState) => ColumnSizingState)) => setPrefs((previous) => ({ ...previous, columnSizing: typeof columnSizing === "function" ? columnSizing(previous.columnSizing) : columnSizing }));

  return { prefs, setColumnOrder, setColumnVisibility, setColumnSizing };
};
