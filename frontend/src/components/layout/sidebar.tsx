"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronLeft, ChevronRight, FileClock, FileText, LayoutGrid, Settings2, ShieldUser, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth/session-context";
import { can } from "@/lib/auth/permissions";
import { useLocalStorageBoolean } from "@/hooks/use-local-storage-boolean";
import { useLocale } from "@/lib/i18n/locale-context";
import type { MessageKey } from "@/lib/i18n/t";

const SIDEBAR_COLLAPSED_KEY = "portal:sidebarCollapsed:v2";

const NAV_SECTIONS = [
  { labelKey: "nav.dashboardSection" as MessageKey, items: [
    { href: "/dashboard", labelKey: "nav.dashboard" as MessageKey, icon: LayoutGrid, action: "VIEW_DASHBOARD" as const },
  ] },
  { labelKey: "nav.recoverySection" as MessageKey, items: [
    { href: "/clients", labelKey: "nav.clientDetails" as MessageKey, icon: Users, action: "VIEW_CLIENTS" as const },
    { href: "/creances", labelKey: "nav.creances" as MessageKey, icon: FileText, action: "VIEW_CLIENTS" as const },
  ] },
  { labelKey: "nav.operationsSection" as MessageKey, items: [
    { href: "/admin/operations", labelKey: "nav.operations" as MessageKey, icon: Settings2, action: "RUN_RELANCE_SCHEDULER" as const },
  ] },
  { labelKey: "nav.notifications" as MessageKey, items: [
    { href: "/notifications", labelKey: "nav.notifications" as MessageKey, icon: Bell, action: "VIEW_NOTIFICATIONS" as const },
  ] },
  { labelKey: "nav.administrationSection" as MessageKey, items: [
    { href: "/admin/audit-logs", labelKey: "nav.auditLogs" as MessageKey, icon: FileClock, action: "VIEW_AUDIT_LOGS" as const },
    { href: "/admin/users", labelKey: "nav.users" as MessageKey, icon: ShieldUser, action: "MANAGE_USERS" as const },
  ] },
] as const;

export const Sidebar = () => {
  const pathname = usePathname();
  const { user } = useSession();
  const { t, isRtl } = useLocale();
  const [collapsed, setCollapsed] = useLocalStorageBoolean(SIDEBAR_COLLAPSED_KEY, true);

  const toggle = () => {
    setCollapsed(!collapsed);
  };

  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => can(user?.role, item.action)),
  })).filter((section) => section.items.length > 0);

  // Collapse points toward the sidebar's outer edge, expand points toward the content — both
  // flip sides when the sidebar itself flips sides in RTL (see the border-e note below).
  const showExpandIcon = collapsed;
  const CollapseIcon = isRtl
    ? showExpandIcon
      ? ChevronLeft
      : ChevronRight
    : showExpandIcon
      ? ChevronRight
      : ChevronLeft;

  return (
    <aside
      className={cn(
        // border-e (inline-end) instead of border-r: in RTL the sidebar sits on the right (flex
        // row direction follows the document's dir automatically), so the divider needs to be on
        // its *inner* edge (facing the content), which is the left side there — border-e tracks
        // that automatically instead of always drawing on the physical right.
        "flex h-screen flex-col border-e bg-red-800 text-white transition-[width] duration-200 dark:bg-red-900",
        collapsed ? "w-14" : "w-56",
      )}
    >
      <div className={cn("flex h-16 items-center border-b border-white/15 px-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && <span className="text-xs font-semibold tracking-widest text-white/80">{t("nav.menu")}</span>}
        <button
          onClick={toggle}
          aria-label={collapsed ? t("nav.expandMenu") : t("nav.collapseMenu")}
          className="flex size-8 items-center justify-center rounded-md text-white/90 hover:bg-white/10"
        >
          <CollapseIcon className="size-4" />
        </button>
      </div>

      <nav className={cn("flex flex-col overflow-y-auto", collapsed ? "gap-2 p-1.5" : "gap-4 p-2")}>
        {sections.map((section) => <div key={section.labelKey} className="space-y-1">
          {!collapsed && <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/55">{t(section.labelKey)}</div>}
          {section.items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          const label = t(item.labelKey);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? label : undefined}
              className={cn(
                "relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors",
                active
                  ? collapsed
                    ? "bg-white/15 text-white"
                    : "bg-white/15 text-white before:absolute before:-start-2 before:h-6 before:w-0.5 before:rounded-e-full before:bg-white"
                  : "text-white/90 hover:bg-white/10",
                collapsed && "justify-center px-0",
              )}
            >
              <Icon className={cn("shrink-0", collapsed ? "size-[18px]" : "size-5")} />
              {!collapsed && <span>{label}</span>}
            </Link>
          );
          })}
        </div>)}
      </nav>
    </aside>
  );
};
