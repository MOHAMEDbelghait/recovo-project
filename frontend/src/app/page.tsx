"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/session-context";

export default function RootPage() {
  const { user, isInitializing } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (isInitializing) return;
    router.replace(user ? "/clients" : "/login");
  }, [isInitializing, user, router]);

  return null;
}
