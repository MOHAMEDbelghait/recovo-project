import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * True only after the client has hydrated — false on the server and on the first client render
 * (so it matches SSR output), then React updates it automatically post-hydration. Use this
 * instead of the classic `useEffect(() => setMounted(true), [])` pattern, which triggers the
 * `react-hooks/set-state-in-effect` lint rule.
 */
export const useHasMounted = () => useSyncExternalStore(subscribe, () => true, () => false);
