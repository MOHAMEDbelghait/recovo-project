"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { SessionProvider } from "@/lib/auth/session-context";
import { LocaleProvider } from "@/lib/i18n/locale-context";

export const Providers = ({ children }: { children: React.ReactNode }) => {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <LocaleProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <TooltipProvider>
              {children}
              <Toaster
                richColors
                position="top-right"
                offset={{ top: 76, right: 16 }}
                mobileOffset={{ top: 76, right: 12, left: 12 }}
                closeButton
              />
            </TooltipProvider>
          </SessionProvider>
        </QueryClientProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
};
