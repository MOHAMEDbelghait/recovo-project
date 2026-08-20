import { useEffect, useRef, useState } from "react";
import { getMyPreferences, updateMyPreferences, type UserPreferences } from "@/lib/api/users";

const ALLOWED_PAGE_SIZES = [10, 20, 50, 100];

export const useTablePageSize = (tableId: string, defaultSize = 20) => {
  const [pageSize, setPageSize] = useState(defaultSize);
  const [ready, setReady] = useState(false);
  const rootRef = useRef<UserPreferences>({});
  const lastSavedRef = useRef(defaultSize);

  useEffect(() => {
    let cancelled = false;
    void getMyPreferences().then((root) => {
      if (cancelled) return;
      rootRef.current = root;
      const pageSizes = root.pageSizes && typeof root.pageSizes === "object" ? root.pageSizes as Record<string, unknown> : {};
      const saved = Number(pageSizes[tableId]);
      const resolved = ALLOWED_PAGE_SIZES.includes(saved) ? saved : defaultSize;
      lastSavedRef.current = resolved;
      setPageSize(resolved);
      setReady(true);
    }).catch(() => setReady(false));
    return () => { cancelled = true; };
  }, [defaultSize, tableId]);

  useEffect(() => {
    if (!ready || pageSize === lastSavedRef.current) return;
    const timeout = window.setTimeout(() => {
      const root = rootRef.current;
      const pageSizes = root.pageSizes && typeof root.pageSizes === "object" ? root.pageSizes as Record<string, unknown> : {};
      void updateMyPreferences({ ...root, pageSizes: { ...pageSizes, [tableId]: pageSize } }).then((saved) => {
        rootRef.current = saved;
        lastSavedRef.current = pageSize;
      }).catch(() => {});
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [pageSize, ready, tableId]);

  return [pageSize, setPageSize] as const;
};
