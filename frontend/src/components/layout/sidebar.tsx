"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronLeft, ChevronRight, FileClock, FileText, LayoutGrid, Route, Settings2, ShieldUser, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth/session-context";
import { can } from "@/lib/auth/permissions";
import { useLocalStorageBoolean } from "@/hooks/use-local-storage-boolean";
import { useLocale } from "@/lib/i18n/locale-context";

const SIDEBAR_COLLAPSED_KEY = "portal:sidebarCollapsed:v2";

const NAV_SECTIONS = [
  { labelKey: "nav.dashboardSection", items: [
    { href: "/dashboard", labelKey: "nav.dashboard", icon: LayoutGrid, action: "VIEW_DASHBOARD" as const },
  ] },
  { labelKey: "nav.recoverySection", items: [
    { href: "/clients", labelKey: "nav.clientDetails", icon: Users, action: "VIEW_CLIENTS" as const },
    { href: "/creances", labelKey: "nav.creances", icon: FileText, action: "VIEW_CLIENTS" as const },
  ] },
  { labelKey: "nav.operationsSection", items: [
    { href: "/admin/operations", labelKey: "nav.operations", icon: Settings2, action: "RUN_RELANCE_SCHEDULER" as const },
  ] },
  { labelKey: "nav.notifications", items: [
    { href: "/notifications", labelKey: "nav.notifications", icon: Bell, action: "VIEW_NOTIFICATIONS" as const },
  ] },
  { labelKey: "nav.administrationSection", items: [
    { href: "/admin/audit-logs", labelKey: "nav.auditLogs", icon: FileClock, action: "VIEW_AUDIT_LOGS" as const },
    { href: "/admin/users", labelKey: "nav.users", icon: ShieldUser, action: "MANAGE_USERS" as const },
    { href: "/admin/recovery-processes", labelKey: "nav.recoveryProcesses", icon: Route, action: "MANAGE_RECOVERY_PROCESSES" as const },
  ] },
] as const;

export interface SidebarNavProps {
  collapsed: boolean;
  onNavigate?: () => void;
  navClassName?: string;
}

export const SidebarNav = ({ collapsed, onNavigate, navClassName }: SidebarNavProps) => {
  const pathname = usePathname();
  const { t } = useLocale();
  const { user } = useSession();

  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => can(user?.role, item.action)),
  })).filter((section) => section.items.length > 0);

  return (
    <nav
      aria-label={t("nav.menu")}
      className={cn("flex flex-col overflow-y-auto", collapsed ? "gap-2 p-1.5" : "gap-4 p-2", navClassName)}
    >
      {sections.map((section) => (
        <div key={section.labelKey} className="space-y-1">
          {!collapsed && (
            <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/55">
              {t(section.labelKey)}
            </div>
          )}
          {section.items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            const label = t(item.labelKey);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={collapsed ? label : undefined}
                aria-current={active ? "page" : undefined}
                onClick={onNavigate}
                className={cn(
                  "relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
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
        </div>
      ))}
    </nav>
  );
};

export const Sidebar = () => {
  const { t, isRtl } = useLocale();
  const [collapsed, setCollapsed] = useLocalStorageBoolean(SIDEBAR_COLLAPSED_KEY, true);

  const toggle = () => {
    setCollapsed(!collapsed);
  };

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
        "hidden h-screen flex-col border-e bg-red-800 text-white transition-[width] duration-200 dark:bg-red-900 md:flex",
        collapsed ? "w-14" : "w-56",
      )}
    >
      <div className={cn("flex h-16 items-center border-b border-white/15 px-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && <span className="text-xs font-semibold tracking-widest text-white/80">{t("nav.menu")}</span>}
        <button
          onClick={toggle}
          aria-label={collapsed ? t("nav.expandMenu") : t("nav.collapseMenu")}
          className="flex min-h-9 min-w-9 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <CollapseIcon className="size-4" />
        </button>
      </div>

      <SidebarNav collapsed={collapsed} navClassName="flex-1" />
    </aside>
  );
};
