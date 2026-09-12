"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useSession } from "@/lib/auth/session-context";
import { can, type PortalAction } from "@/lib/auth/permissions";
import { useLocale } from "@/lib/i18n/locale-context";

/**
 * Full-page gate: redirects away if the current role can't perform `action`. Use for pages that
 * should not be reachable at all by a role (e.g. /admin/users), not for hiding individual buttons
 * — use `can()` directly for those (see frontend-agent-rules.md §4).
 */
export const RoleGate = ({ action, children }: { action: PortalAction; children: React.ReactNode }) => {
  const { t } = useLocale();
  const { user } = useSession();
  const router = useRouter();
  const allowed = can(user?.role, action);

  useEffect(() => {
    if (!allowed) router.replace("/clients");
  }, [allowed, router]);

  if (!allowed) {
    return (
      <div
        className="flex min-h-[50vh] flex-col items-center justify-center gap-3"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <span className="text-sm text-muted-foreground">{t("common.loading")}</span>
      </div>
    );
  }

  return <>{children}</>;
};
