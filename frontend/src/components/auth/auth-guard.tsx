"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/session-context";
import { Loader2 } from "lucide-react";

/** Redirects to /login when the backend reports that there is no authenticated session. */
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
