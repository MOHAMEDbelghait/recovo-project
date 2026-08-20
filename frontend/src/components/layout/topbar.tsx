"use client";

import { Bell, Search } from "lucide-react";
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
      <label className="relative hidden lg:block">
        <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input aria-label={t("topbar.globalSearch")} placeholder={t("topbar.globalSearchPlaceholder")} className="h-9 w-72 rounded-lg border bg-muted/35 ps-9 pe-3 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15" />
      </label>
      <button aria-label={t("topbar.notifications")} className="relative flex size-9 items-center justify-center rounded-lg border hover:bg-muted"><Bell className="size-4" /><span className="absolute -end-1 -top-1 flex size-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white">3</span></button>
      <ThemeToggle />
      <LanguageMenu />
      <UserMenu />
    </div>
  </header>
  );
};
