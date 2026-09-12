"use client";

import { useState } from "react";
import { Menu, XIcon } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LanguageMenu } from "@/components/layout/language-menu";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationsMenu } from "@/components/layout/notifications-menu";
import { SidebarNav } from "@/components/layout/sidebar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n/locale-context";

export const Topbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t, isRtl } = useLocale();

  return (
    <header className="flex h-16 items-center justify-between border-b bg-background px-4 sm:px-6">
      <div className="flex items-center gap-2">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("nav.expandMenu")}
              className="min-h-9 min-w-9 md:hidden"
            >
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side={isRtl ? "right" : "left"}
            showCloseButton={false}
            className="w-[280px] gap-0 border-white/15 bg-red-800 p-0 text-white dark:bg-red-900 sm:max-w-sm"
          >
            <SheetHeader className="flex h-16 flex-row items-center justify-between border-b border-white/15 px-4">
              <SheetTitle className="text-xs font-semibold uppercase tracking-widest text-white/80">
                {t("nav.menu")}
              </SheetTitle>
              <SheetClose asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.close")}
                  className="min-h-9 min-w-9 text-white/90 hover:bg-white/10 hover:text-white focus-visible:ring-white/70"
                >
                  <XIcon className="size-4" />
                </Button>
              </SheetClose>
            </SheetHeader>
            <SidebarNav
              collapsed={false}
              onNavigate={() => setMobileOpen(false)}
              navClassName="flex-1 p-2"
            />
          </SheetContent>
        </Sheet>
        <BrandLogo />
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <ThemeToggle />
        <LanguageMenu />
        <NotificationsMenu />
        <UserMenu />
      </div>
    </header>
  );
};
