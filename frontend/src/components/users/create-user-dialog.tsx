"use client";

import { useId, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { createUser } from "@/lib/api/users";
import { useLocale } from "@/lib/i18n/locale-context";
import { roleKey } from "@/lib/i18n/role-label";
import { UserRole } from "@/types/user";
import { ApiError } from "@/types/api";

export const CreateUserDialog = () => {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const usernameId = useId();
  const usernameErrorId = `${usernameId}-error`;
  const roleSelectId = useId();

  const CreateUserSchema = useMemo(
    () =>
      z.object({
        username: z.string().min(1, t("auth.usernameRequired")),
        role: z.nativeEnum(UserRole),
      }),
    [t],
  );
  type CreateUserValues = z.infer<typeof CreateUserSchema>;

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<CreateUserValues>({
    resolver: zodResolver(CreateUserSchema),
    defaultValues: { role: UserRole.USER },
  });

  const mutation = useMutation({
    mutationFn: createUser,
    onSuccess: (user) => {
      toast.success(t("users.addedAsToast", { username: user.username, role: t(roleKey(user.role)) }));
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setOpen(false);
      reset();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t("users.createFailToast")),
  });

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setError(null); }}>
      <DialogTrigger asChild>
        <Button className="gap-2 bg-red-600 hover:bg-red-700">
          <UserPlus className="size-4" />
          {t("users.addUser")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit((values) => { setError(null); mutation.mutate(values); })}>
          <DialogHeader>
            <DialogTitle>{t("users.dialogTitle")}</DialogTitle>
            <DialogDescription>{t("users.dialogDescription")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor={usernameId}>{t("users.username")}</Label>
              <Input
                id={usernameId}
                placeholder={t("users.usernamePlaceholder")}
                aria-invalid={!!errors.username}
                aria-describedby={errors.username ? usernameErrorId : undefined}
                {...register("username")}
              />
              {errors.username && (
                <p id={usernameErrorId} className="text-sm text-destructive">
                  {errors.username.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor={roleSelectId}>{t("users.role")}</Label>
              <Controller
                name="role"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id={roleSelectId} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(UserRole).map((role) => (
                        <SelectItem key={role} value={role}>
                          {t(roleKey(role))}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={mutation.isPending} className="gap-2">
              {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
              {t("users.addUser")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
