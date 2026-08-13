import { useEffect, useState } from "react";
import type { ColumnVisibilityState, ColumnSizingState } from "@tanstack/react-table";

export interface ColumnPrefs {
  columnOrder: string[];
  columnVisibility: ColumnVisibilityState;
  columnSizing: ColumnSizingState;
}

const storageKey = (username: string, tableId: string) => `columnPrefs:${username}:${tableId}`;

const readPrefs = (username: string, tableId: string, defaults: ColumnPrefs): ColumnPrefs => {
  if (typeof window === "undefined") return defaults;
  const raw = window.localStorage.getItem(storageKey(username, tableId));
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<ColumnPrefs>;
    return {
      columnOrder: parsed.columnOrder?.length ? parsed.columnOrder : defaults.columnOrder,
      columnVisibility: parsed.columnVisibility ?? defaults.columnVisibility,
      // Merge over defaults rather than replace outright, so a column added after a user already
      // saved prefs (or one they've never resized) still gets a sane default width.
      columnSizing: { ...defaults.columnSizing, ...parsed.columnSizing },
    };
  } catch {
    return defaults;
  }
};

/**
 * Persists column order/visibility/widths per-user in localStorage (no backend preferences
 * endpoint — see backend/backend-suggestions.md #11) and restores them on next login on the same
 * machine. Read synchronously on first render so there's no visible layout shift after mount.
 */
export const useColumnPrefs = (username: string, tableId: string, defaults: ColumnPrefs) => {
  const [prefs, setPrefs] = useState<ColumnPrefs>(() => readPrefs(username, tableId, defaults));

  useEffect(() => {
    window.localStorage.setItem(storageKey(username, tableId), JSON.stringify(prefs));
  }, [prefs, username, tableId]);

  const setColumnOrder = (columnOrder: string[]) => setPrefs((prev) => ({ ...prev, columnOrder }));
  const setColumnVisibility = (
    columnVisibility: ColumnVisibilityState | ((prev: ColumnVisibilityState) => ColumnVisibilityState),
  ) =>
    setPrefs((prev) => ({
      ...prev,
      columnVisibility:
        typeof columnVisibility === "function" ? columnVisibility(prev.columnVisibility) : columnVisibility,
    }));
  const setColumnSizing = (
    columnSizing: ColumnSizingState | ((prev: ColumnSizingState) => ColumnSizingState),
  ) =>
    setPrefs((prev) => ({
      ...prev,
      columnSizing: typeof columnSizing === "function" ? columnSizing(prev.columnSizing) : columnSizing,
    }));

  return { prefs, setColumnOrder, setColumnVisibility, setColumnSizing };
};
