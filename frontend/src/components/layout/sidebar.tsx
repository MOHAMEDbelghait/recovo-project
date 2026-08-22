"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, FileClock, FileText, LayoutGrid, Settings2, ShieldUser, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth/session-context";
import { can } from "@/lib/auth/permissions";
import { useLocalStorageBoolean } from "@/hooks/use-local-storage-boolean";
import { useLocale } from "@/lib/i18n/locale-context";
import type { MessageKey } from "@/lib/i18n/t";

const SIDEBAR_COLLAPSED_KEY = "portal:sidebarCollapsed";

const NAV_ITEMS = [
  { href: "/dashboard", labelKey: "nav.dashboard" as MessageKey, icon: LayoutGrid, action: "VIEW_DASHBOARD" as const },
  { href: "/clients", labelKey: "nav.clientDetails" as MessageKey, icon: Users, action: "VIEW_CLIENTS" as const },
  { href: "/creances", labelKey: "nav.creances" as MessageKey, icon: FileText, action: "VIEW_CLIENTS" as const },
  { href: "/admin/audit-logs", labelKey: "nav.auditLogs" as MessageKey, icon: FileClock, action: "VIEW_AUDIT_LOGS" as const },
  { href: "/admin/operations", labelKey: "nav.operations" as MessageKey, icon: Settings2, action: "RUN_RELANCE_SCHEDULER" as const },
  { href: "/admin/users", labelKey: "nav.users" as MessageKey, icon: ShieldUser, action: "MANAGE_USERS" as const },
];

export const Sidebar = () => {
  const pathname = usePathname();
  const { user } = useSession();
  const { t, isRtl } = useLocale();
  const [collapsed, setCollapsed] = useLocalStorageBoolean(SIDEBAR_COLLAPSED_KEY, false);

  const toggle = () => {
    setCollapsed(!collapsed);
  };

  const items = NAV_ITEMS.filter((item) => can(user?.role, item.action));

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
        collapsed ? "w-16" : "w-56",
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

      <nav className="flex flex-col gap-1 p-2">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          const label = t(item.labelKey);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? label : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "bg-white text-red-600" : "text-white/90 hover:bg-white/10",
                collapsed && "justify-center px-0",
              )}
            >
              <Icon className="size-5 shrink-0" />
              {!collapsed && <span>{label}</span>}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
};
