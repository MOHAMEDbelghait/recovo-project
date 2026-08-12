"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, LayoutGrid, ShieldUser, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth/session-context";
import { can } from "@/lib/auth/permissions";
import { useLocalStorageBoolean } from "@/hooks/use-local-storage-boolean";

const SIDEBAR_COLLAPSED_KEY = "portal:sidebarCollapsed";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid, action: "VIEW_DASHBOARD" as const },
  { href: "/clients", label: "Client Details", icon: Users, action: "VIEW_CLIENTS" as const },
  { href: "/admin/users", label: "Users", icon: ShieldUser, action: "MANAGE_USERS" as const },
];

export const Sidebar = () => {
  const pathname = usePathname();
  const { user } = useSession();
  const [collapsed, setCollapsed] = useLocalStorageBoolean(SIDEBAR_COLLAPSED_KEY, false);

  const toggle = () => {
    setCollapsed(!collapsed);
  };

  const items = NAV_ITEMS.filter((item) => can(user?.role, item.action));

  return (
    <aside
      className={cn(
        "flex h-screen flex-col border-r bg-red-600 text-white transition-[width] duration-200",
        collapsed ? "w-16" : "w-56",
      )}
    >
      <div className={cn("flex h-16 items-center border-b border-white/15 px-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && <span className="text-xs font-semibold tracking-widest text-white/80">MENU</span>}
        <button
          onClick={toggle}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          className="flex size-8 items-center justify-center rounded-md text-white/90 hover:bg-white/10"
        >
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
        </button>
      </div>

      <nav className="flex flex-col gap-1 p-2">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "bg-white text-red-600" : "text-white/90 hover:bg-white/10",
                collapsed && "justify-center px-0",
              )}
            >
              <Icon className="size-5 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
};
