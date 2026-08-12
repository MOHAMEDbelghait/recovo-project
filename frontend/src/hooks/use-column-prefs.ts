import { useEffect, useState } from "react";
import type { ColumnVisibilityState } from "@tanstack/react-table";

export interface ColumnPrefs {
  columnOrder: string[];
  columnVisibility: ColumnVisibilityState;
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
    };
  } catch {
    return defaults;
  }
};

/**
 * Persists column order/visibility per-user in localStorage (no backend preferences endpoint —
 * see backend/backend-suggestions.md #11) and restores them on next login on the same machine.
 * Read synchronously on first render so there's no visible layout shift after mount.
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

  return { prefs, setColumnOrder, setColumnVisibility };
};
