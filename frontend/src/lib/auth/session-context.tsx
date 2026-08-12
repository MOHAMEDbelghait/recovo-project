"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import * as authApi from "@/lib/api/auth";
import { registerUnauthorizedHandler } from "@/lib/api/client";
import { clearSession, getSession, saveSession, subscribeToSession } from "@/lib/auth/session";
import { useHasMounted } from "@/hooks/use-has-mounted";
import type { SessionUser } from "@/types/user";

interface SessionContextValue {
  user: SessionUser | null;
  /** True until the client has hydrated — avoids a flash of gated content before localStorage can be read. */
  isInitializing: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const getServerSnapshot = () => null;

export const SessionProvider = ({ children }: { children: React.ReactNode }) => {
  // The session cache lives in lib/auth/session.ts (a tiny external store, see its pub-sub) —
  // login/logout write to it directly, and this subscription re-renders automatically. No local
  // useState/useEffect duplication needed.
  const user = useSyncExternalStore(subscribeToSession, getSession, getServerSnapshot);
  const isInitializing = !useHasMounted();
  const router = useRouter();

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearSession();
      router.replace("/login");
    });
  }, [router]);

  const login = useCallback(async (username: string, password: string) => {
    const sessionUser = await authApi.login(username, password);
    saveSession(sessionUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearSession();
      router.replace("/login");
    }
  }, [router]);

  return (
    <SessionContext.Provider value={{ user, isInitializing, login, logout }}>{children}</SessionContext.Provider>
  );
};

export const useSession = (): SessionContextValue => {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within a SessionProvider");
  return ctx;
};
