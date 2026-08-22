"use client";

import { useQuery } from "@tanstack/react-query";
import { ShieldUser } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleGate } from "@/components/auth/role-gate";
import { CreateUserDialog } from "@/components/users/create-user-dialog";
import { UserRowActions } from "@/components/users/user-row-actions";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { roleKey } from "@/lib/i18n/role-label";
import { listUsers } from "@/lib/api/users";
import { formatDate } from "@/lib/format";
import { ApiError } from "@/types/api";

function UsersPageContent() {
  const { user: currentUser } = useSession();
  const { t } = useLocale();
  const usersQuery = useQuery({
    queryKey: ["users", { page: 1, limit: 100 }],
    queryFn: () => listUsers({ page: 1, limit: 100, sortBy: "username", order: "asc" }),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm"><ShieldUser className="size-5" /></span>
            <h1 className="translate-y-0.5 text-2xl font-bold tracking-tight">{t("users.title")}</h1>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{t("users.subtitle")}</p>
        </div>
        <CreateUserDialog />
      </div>

      {usersQuery.isError && (
        <Alert variant="destructive">
          <AlertTitle>{t("users.loadErrorTitle")}</AlertTitle>
          <AlertDescription>
            {usersQuery.error instanceof ApiError ? usersQuery.error.message : t("users.genericError")}
          </AlertDescription>
        </Alert>
      )}

      {usersQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("users.username")}</TableHead>
                <TableHead>{t("users.role")}</TableHead>
                <TableHead>{t("users.status")}</TableHead>
                <TableHead>{t("users.added")}</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {usersQuery.data?.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                    {t("users.noUsersYet")}
                  </TableCell>
                </TableRow>
              )}
              {usersQuery.data?.items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">{user.username}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{t(roleKey(user.role))}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={user.isActive ? "outline" : "destructive"}>
                      {user.isActive ? t("users.active") : t("users.inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(user.createdAt)}</TableCell>
                  <TableCell>
                    {currentUser && <UserRowActions user={user} currentUserId={currentUser.id} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

export default function UsersPage() {
  return (
    <RoleGate action="MANAGE_USERS">
      <UsersPageContent />
    </RoleGate>
  );
}
