"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/session-context";
import { Loader2 } from "lucide-react";

/** Redirects to /login when there's no cached session. Real auth is still enforced per-request by the backend. */
export const AuthGuard = ({ children }: { children: React.ReactNode }) => {
  const { user, isInitializing } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isInitializing && !user) router.replace("/login");
  }, [isInitializing, user, router]);

  if (isInitializing || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return <>{children}</>;
};
