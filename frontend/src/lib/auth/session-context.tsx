"use client";

import { createContext, useCallback, useContext, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import * as authApi from "@/lib/api/auth";
import { registerUnauthorizedHandler } from "@/lib/api/client";
import type { SessionUser } from "@/types/user";

interface SessionContextValue {
  user: SessionUser | null;
  isInitializing: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const SESSION_QUERY_KEY = ["auth", "me"] as const;
const SessionContext = createContext<SessionContextValue | null>(null);

export const SessionProvider = ({ children }: { children: React.ReactNode }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: authApi.getCurrentUser,
    retry: false,
    staleTime: 0,
  });

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      queryClient.setQueryData(SESSION_QUERY_KEY, null);
      router.replace("/login");
    });
  }, [queryClient, router]);

  const login = useCallback(async (username: string, password: string) => {
    const sessionUser = await authApi.login(username, password);
    queryClient.setQueryData(SESSION_QUERY_KEY, sessionUser);
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      queryClient.setQueryData(SESSION_QUERY_KEY, null);
      router.replace("/login");
    }
  }, [queryClient, router]);

  return (
    <SessionContext.Provider
      value={{
        user: sessionQuery.data ?? null,
        isInitializing: sessionQuery.isPending,
        login,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
};

export const useSession = (): SessionContextValue => {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within a SessionProvider");
  return ctx;
};
