"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/components/auth/login-form";
import { BrandLogo } from "@/components/layout/brand-logo";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";

export default function LoginPage() {
  const { user, isInitializing } = useSession();
  const { t } = useLocale();
  const router = useRouter();

  useEffect(() => {
    if (!isInitializing && user) router.replace("/clients");
  }, [isInitializing, user, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex justify-center">
          <BrandLogo className="scale-125" />
        </div>
        <Card>
          <CardHeader>
            <CardTitle as="h1">{t("auth.signIn")}</CardTitle>
            <CardDescription>{t("auth.signInSubtitle")}</CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
