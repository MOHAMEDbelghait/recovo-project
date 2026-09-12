"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { roleKey } from "@/lib/i18n/role-label";

export const UserMenu = () => {
  const { user, logout } = useSession();
  const { t } = useLocale();
  if (!user) return null;

  const initial = user.username.charAt(0).toUpperCase();
  const roleLabel = t(roleKey(user.role));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-auto min-h-9 gap-2 px-2 py-1.5"
          aria-label={`${user.username}, ${roleLabel}`}
        >
          <Avatar className="size-8 bg-red-600">
            <AvatarFallback className="bg-red-600 text-white">{initial}</AvatarFallback>
          </Avatar>
          <span className="hidden text-start sm:block">
            <span className="block text-sm font-medium leading-none">{user.username}</span>
          </span>
          <Badge variant="destructive" className="uppercase">
            {roleLabel}
          </Badge>
          <ChevronDown className="size-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <div className="font-medium">{user.username}</div>
          <div className="text-xs font-normal text-muted-foreground">{roleLabel}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => logout()}>
          <LogOut className="size-4" />
          {t("topbar.logOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
