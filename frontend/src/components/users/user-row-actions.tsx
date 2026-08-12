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
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { ApiError } from "@/types/api";
import { UserRole, type User } from "@/types/user";

export const UserRowActions = ({ user, currentUserId }: { user: User; currentUserId: string }) => {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["users"] });

  const changeRole = useMutation({
    mutationFn: (role: UserRole) => updateUser(user.id, { role }),
    onSuccess: (updated) => {
      toast.success(`${updated.username} is now ${ROLE_LABELS[updated.role]}.`);
      invalidate();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : "Failed to update role."),
  });

  const toggleActive = useMutation({
    mutationFn: () => (user.isActive ? deactivateUser(user.id) : updateUser(user.id, { isActive: true })),
    onSuccess: (updated) => {
      toast.success(`${updated.username} ${updated.isActive ? "activated" : "deactivated"}.`);
      invalidate();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : "Failed to update status."),
  });

  const isSelf = user.id === currentUserId;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" disabled={isSelf} title={isSelf ? "You can't modify your own account" : undefined}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {Object.values(UserRole)
          .filter((role) => role !== user.role)
          .map((role) => (
            <DropdownMenuItem key={role} onSelect={() => changeRole.mutate(role)}>
              Change role to {ROLE_LABELS[role]}
            </DropdownMenuItem>
          ))}
        <DropdownMenuItem variant="destructive" onSelect={() => toggleActive.mutate()}>
          {user.isActive ? "Deactivate" : "Reactivate"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
