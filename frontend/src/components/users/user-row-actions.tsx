"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deactivateUser, updateUser } from "@/lib/api/users";
import { useLocale } from "@/lib/i18n/locale-context";
import { roleKey } from "@/lib/i18n/role-label";
import { ApiError } from "@/types/api";
import { UserRole, type User } from "@/types/user";

export const UserRowActions = ({ user, currentUserId }: { user: User; currentUserId: string }) => {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["users"] });

  const changeRole = useMutation({
    mutationFn: (role: UserRole) => updateUser(user.id, { role }),
    onSuccess: (updated) => {
      toast.success(t("users.roleUpdatedToast", { username: updated.username, role: t(roleKey(updated.role)) }));
      invalidate();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : t("users.roleUpdateFailToast")),
  });

  const toggleActive = useMutation({
    mutationFn: () => (user.isActive ? deactivateUser(user.id) : updateUser(user.id, { isActive: true })),
    onSuccess: (updated) => {
      toast.success(
        updated.isActive
          ? t("users.activatedToast", { username: updated.username })
          : t("users.deactivatedToast", { username: updated.username }),
      );
      invalidate();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : t("users.statusUpdateFailToast")),
  });

  const isSelf = user.id === currentUserId;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" disabled={isSelf} title={isSelf ? t("users.cantModifySelf") : undefined} aria-label={t("common.actions")}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {Object.values(UserRole)
          .filter((role) => role !== user.role)
          .map((role) => (
            <DropdownMenuItem key={role} onSelect={() => changeRole.mutate(role)}>
              {t("users.changeRoleTo", { role: t(roleKey(role)) })}
            </DropdownMenuItem>
          ))}
        <DropdownMenuItem variant="destructive" onSelect={() => toggleActive.mutate()}>
          {user.isActive ? t("users.deactivate") : t("users.reactivate")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
