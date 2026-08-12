"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/session-context";
import { can, type PortalAction } from "@/lib/auth/permissions";

/**
 * Full-page gate: redirects away if the current role can't perform `action`. Use for pages that
 * should not be reachable at all by a role (e.g. /admin/users), not for hiding individual buttons
 * — use `can()` directly for those (see frontend-agent-rules.md §4).
 */
export const RoleGate = ({ action, children }: { action: PortalAction; children: React.ReactNode }) => {
  const { user } = useSession();
  const router = useRouter();
  const allowed = can(user?.role, action);

  useEffect(() => {
    if (!allowed) router.replace("/clients");
  }, [allowed, router]);

  if (!allowed) return null;
  return <>{children}</>;
};
