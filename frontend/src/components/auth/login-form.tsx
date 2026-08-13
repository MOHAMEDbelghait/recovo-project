"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { ApiError } from "@/types/api";

export const LoginForm = () => {
  const { login } = useSession();
  const { t } = useLocale();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  // Built per-render off `t` (not a module-level constant) so validation messages follow the
  // active locale — zodResolver just needs a fresh schema instance when the language changes.
  const LoginSchema = useMemo(
    () =>
      z.object({
        username: z.string().min(1, t("auth.usernameRequired")),
        password: z.string().min(1, t("auth.passwordRequired")),
      }),
    [t],
  );
  type LoginValues = z.infer<typeof LoginSchema>;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(LoginSchema) });

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      await login(values.username, values.password);
      router.replace("/clients");
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : t("auth.genericError"));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="username">{t("auth.usernameLabel")}</Label>
        <Input id="username" autoComplete="username" autoFocus {...register("username")} />
        {errors.username && <p className="text-sm text-destructive">{errors.username.message}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">{t("auth.passwordLabel")}</Label>
        <Input id="password" type="password" autoComplete="current-password" {...register("password")} />
        {errors.password && <p className="text-sm text-destructive">{errors.password.message}</p>}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="size-4 animate-spin" />}
        {t("auth.signIn")}
      </Button>
    </form>
  );
};
