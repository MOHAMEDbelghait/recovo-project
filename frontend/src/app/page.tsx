"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";

export default function RootPage() {
  const { user, isInitializing } = useSession();
  const { t } = useLocale();
  const router = useRouter();

  useEffect(() => {
    if (isInitializing) return;
    router.replace(user ? "/clients" : "/login");
  }, [isInitializing, user, router]);

  if (isInitializing || !user) {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-3"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <span className="text-sm text-muted-foreground">{t("common.loading")}</span>
      </div>
    );
  }

  return null;
}
