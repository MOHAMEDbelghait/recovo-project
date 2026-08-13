"use client";

import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CLIENT_COLUMN_META, FROZEN_COLUMN_IDS } from "@/components/clients/columns";
import { useLocale } from "@/lib/i18n/locale-context";
import type { ColumnVisibilityState } from "@tanstack/react-table";

interface ColumnVisibilityMenuProps {
  visibility: ColumnVisibilityState;
  onChange: (next: ColumnVisibilityState) => void;
}

export const ColumnVisibilityMenu = ({ visibility, onChange }: ColumnVisibilityMenuProps) => {
  const { t } = useLocale();
  const toggle = (id: string) => onChange({ ...visibility, [id]: visibility[id] === false ? true : false });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-9 gap-2 rounded-full">
          <SlidersHorizontal className="size-4" />
          {t("columnVisibility.trigger")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>{t("columnVisibility.showHideColumns")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <ScrollArea className="h-72">
          <div className="flex flex-col gap-1 p-1">
            {CLIENT_COLUMN_META.map((col) => {
              const frozen = FROZEN_COLUMN_IDS.includes(col.id);
              const checked = frozen ? true : visibility[col.id] !== false;
              return (
                <label
                  key={col.id}
                  className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent aria-disabled:opacity-50"
                  aria-disabled={frozen}
                >
                  <Checkbox checked={checked} disabled={frozen} onCheckedChange={() => toggle(col.id)} />
                  {/* col.label is a schema field name (custcode, Nom_Compte, ...), not UI copy — not translated, see en.ts */}
                  <span>{col.label}</span>
                  {frozen && <span className="ms-auto text-xs text-muted-foreground">{t("columnVisibility.pinned")}</span>}
                </label>
              );
            })}
          </div>
        </ScrollArea>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
