"use client";

import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHasMounted } from "@/hooks/use-has-mounted";
import { useLocale } from "@/lib/i18n/locale-context";

export const ThemeToggle = () => {
  const { resolvedTheme, setTheme } = useTheme();
  const { t } = useLocale();
  // Avoids a hydration mismatch: the resolved theme isn't known until after mount.
  const mounted = useHasMounted();

  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={t("topbar.toggleTheme")}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="min-h-9 min-w-9"
    >
      {mounted && resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
};
