import { useEffect, useRef, useState } from "react";
import type { ColumnVisibilityState, ColumnSizingState } from "@tanstack/react-table";
import { getMyPreferences, updateMyPreferences, type UserPreferences } from "@/lib/api/users";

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

const tablePrefsFromRoot = (root: UserPreferences, tableId: string, defaults: ColumnPrefs): ColumnPrefs | null => {
  const tables = root.tables;
  if (!tables || typeof tables !== "object") return null;
  return normalizePrefs((tables as Record<string, unknown>)[tableId], defaults);
};

/** Backend profile is authoritative; localStorage is a first-paint cache and offline fallback. */
export const useColumnPrefs = (username: string, tableId: string, defaults: ColumnPrefs) => {
  const [prefs, setPrefs] = useState<ColumnPrefs>(() => readPrefs(username, tableId, defaults));
  const [serverReady, setServerReady] = useState(false);
  const rootPrefsRef = useRef<UserPreferences>({});
  const lastSyncedRef = useRef("");

  useEffect(() => {
    let cancelled = false;
    const localPrefs = readPrefs(username, tableId, defaults);
    lastSyncedRef.current = "";
    void getMyPreferences().then(async (root) => {
      if (cancelled) return;
      rootPrefsRef.current = root;
      const serverPrefs = tablePrefsFromRoot(root, tableId, defaults);
      const resolved = serverPrefs ?? localPrefs;
      setPrefs(resolved);
      lastSyncedRef.current = JSON.stringify(resolved);
      setServerReady(true);
      if (!serverPrefs) {
        const tables = root.tables && typeof root.tables === "object" ? root.tables as Record<string, unknown> : {};
        const saved = await updateMyPreferences({ ...root, tables: { ...tables, [tableId]: resolved } });
        if (!cancelled) rootPrefsRef.current = saved;
      }
    }).catch(() => { if (!cancelled) setServerReady(false); });
    return () => { cancelled = true; };
  }, [username, tableId, defaults]);

  useEffect(() => {
    window.localStorage.setItem(storageKey(username, tableId), JSON.stringify(prefs));
  }, [prefs, username, tableId]);

  useEffect(() => {
    if (!serverReady) return;
    const serialized = JSON.stringify(prefs);
    if (serialized === lastSyncedRef.current) return;
    const timeout = window.setTimeout(() => {
      const root = rootPrefsRef.current;
      const tables = root.tables && typeof root.tables === "object" ? root.tables as Record<string, unknown> : {};
      void updateMyPreferences({ ...root, tables: { ...tables, [tableId]: prefs } }).then((saved) => {
        rootPrefsRef.current = saved;
        lastSyncedRef.current = serialized;
      }).catch(() => {});
    }, 600);
    return () => window.clearTimeout(timeout);
  }, [prefs, serverReady, tableId]);

  const setColumnOrder = (columnOrder: string[]) => setPrefs((previous) => ({ ...previous, columnOrder }));
  const setColumnVisibility = (columnVisibility: ColumnVisibilityState | ((previous: ColumnVisibilityState) => ColumnVisibilityState)) => setPrefs((previous) => ({ ...previous, columnVisibility: typeof columnVisibility === "function" ? columnVisibility(previous.columnVisibility) : columnVisibility }));
  const setColumnSizing = (columnSizing: ColumnSizingState | ((previous: ColumnSizingState) => ColumnSizingState)) => setPrefs((previous) => ({ ...previous, columnSizing: typeof columnSizing === "function" ? columnSizing(previous.columnSizing) : columnSizing }));

  return { prefs, setColumnOrder, setColumnVisibility, setColumnSizing };
};
