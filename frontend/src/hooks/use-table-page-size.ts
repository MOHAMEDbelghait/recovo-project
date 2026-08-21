import { useEffect, useState } from "react";

const ALLOWED_PAGE_SIZES = [10, 20, 50, 100];

export const useTablePageSize = (tableId: string, defaultSize = 100) => {
  const [pageSize, setPageSize] = useState(defaultSize);
  const [ready, setReady] = useState(false);
  const storageKey = `tablePageSize:v2:${tableId}`;

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(storageKey));
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setPageSize(ALLOWED_PAGE_SIZES.includes(saved) ? saved : defaultSize);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [defaultSize, storageKey]);

  useEffect(() => {
    if (!ready) return;
    window.localStorage.setItem(storageKey, String(pageSize));
  }, [pageSize, ready, storageKey]);

  return [pageSize, setPageSize] as const;
};
