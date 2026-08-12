"use client";

import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * UI-only stub for V1 — English is the only implemented language. The control is present (matches
 * the mockups) so the affordance is visible, but selecting anything other than English is a no-op.
 */
export const LanguageMenu = () => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" className="gap-2">
        <Globe className="size-4" />
        English
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem disabled>English (active)</DropdownMenuItem>
      <DropdownMenuItem disabled>Français — coming soon</DropdownMenuItem>
      <DropdownMenuItem disabled>العربية — coming soon</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);
