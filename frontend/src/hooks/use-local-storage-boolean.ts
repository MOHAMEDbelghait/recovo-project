import { useCallback, useSyncExternalStore } from "react";

const listenersByKey = new Map<string, Set<() => void>>();

const getListeners = (key: string) => {
  if (!listenersByKey.has(key)) listenersByKey.set(key, new Set());
  return listenersByKey.get(key)!;
};

/**
 * A boolean persisted in localStorage, read via useSyncExternalStore so the SSR/first-hydration
 * pass safely falls back to `defaultValue` with no `useEffect` + `setState` needed (see
 * useHasMounted.ts for the same rationale).
 */
export const useLocalStorageBoolean = (key: string, defaultValue: boolean): [boolean, (next: boolean) => void] => {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const listeners = getListeners(key);
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    [key],
  );

  const getSnapshot = useCallback(() => {
    const raw = window.localStorage.getItem(key);
    return raw === null ? defaultValue : raw === "true";
  }, [key, defaultValue]);

  const value = useSyncExternalStore(subscribe, getSnapshot, () => defaultValue);

  const setValue = useCallback(
    (next: boolean) => {
      window.localStorage.setItem(key, String(next));
      getListeners(key).forEach((listener) => listener());
    },
    [key],
  );

  return [value, setValue];
};
