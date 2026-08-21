"use client";

import { Bell } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LanguageMenu } from "@/components/layout/language-menu";
import { UserMenu } from "@/components/layout/user-menu";
import { useLocale } from "@/lib/i18n/locale-context";

export const Topbar = () => {
  const { t } = useLocale();
  return (
  <header className="flex h-16 items-center justify-between border-b bg-background px-4 sm:px-6">
    <BrandLogo />
    <div className="flex items-center gap-3">
      <button aria-label={t("topbar.notifications")} className="relative flex size-9 items-center justify-center rounded-lg border hover:bg-muted"><Bell className="size-4" /><span className="absolute -end-1 -top-1 flex size-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white">3</span></button>
      <ThemeToggle />
      <LanguageMenu />
      <UserMenu />
    </div>
  </header>
  );
};
