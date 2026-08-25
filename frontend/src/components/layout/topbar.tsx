"use client";

import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LanguageMenu } from "@/components/layout/language-menu";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationsMenu } from "@/components/layout/notifications-menu";

export const Topbar = () => {
  return (
  <header className="flex h-16 items-center justify-between border-b bg-background px-4 sm:px-6">
    <BrandLogo />
    <div className="flex items-center gap-3">
      <ThemeToggle />
      <LanguageMenu />
      <NotificationsMenu />
      <UserMenu />
    </div>
  </header>
  );
};
