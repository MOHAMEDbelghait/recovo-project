"use client";

import { Download, Palette, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ColumnVisibilityMenu } from "@/components/clients/column-visibility-menu";
import { ImportExcelDialog } from "@/components/clients/import-excel-dialog";
import { can } from "@/lib/auth/permissions";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";
import type { ClientsFilters } from "@/lib/clients-filters";
import type { ColumnVisibilityState } from "@tanstack/react-table";
import type { UserRole } from "@/types/user";
import { cn } from "@/lib/utils";

const MIN_DEBT_OPTIONS = [
  { value: "ALL", label: "All Amounts" },
  { value: "100000", label: "> 100,000 DZD" },
  { value: "500000", label: "> 500,000 DZD" },
  { value: "1000000", label: "> 1,000,000 DZD" },
];

interface ClientsToolbarProps {
  role: UserRole | undefined;
  filters: ClientsFilters;
  onFiltersChange: (filters: ClientsFilters) => void;
  colorsEnabled: boolean;
  onColorsToggle: () => void;
  columnVisibility: ColumnVisibilityState;
  onColumnVisibilityChange: (next: ColumnVisibilityState) => void;
  onExport: () => void;
}

export const ClientsToolbar = ({
  role,
  filters,
  onFiltersChange,
  colorsEnabled,
  onColorsToggle,
  columnVisibility,
  onColumnVisibilityChange,
  onExport,
}: ClientsToolbarProps) => {
  const set = <K extends keyof ClientsFilters>(key: K, value: ClientsFilters[K]) =>
    onFiltersChange({ ...filters, [key]: value });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-64 flex-1">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search custcode, name, wilaya..."
            className="pl-8"
            value={filters.search}
            onChange={(e) => set("search", e.target.value)}
          />
        </div>

        <Button
          variant="outline"
          onClick={onColorsToggle}
          className={cn("gap-2", colorsEnabled && "border-red-300 text-red-600")}
        >
          <Palette className="size-4" />
          Colors: {colorsEnabled ? "ON" : "OFF"}
        </Button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {can(role, "IMPORT_EXCEL") && <ImportExcelDialog />}
          {can(role, "EXPORT") && (
            <Button variant="outline" onClick={onExport} className="gap-2">
              <Download className="size-4" />
              Export
            </Button>
          )}
          <ColumnVisibilityMenu visibility={columnVisibility} onChange={onColumnVisibilityChange} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.wilaya || "ALL"} onValueChange={(v) => set("wilaya", v === "ALL" ? "" : v)}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All Wilayas" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Wilayas</SelectItem>
            {ALGERIA_WILAYAS.map((w) => (
              <SelectItem key={w} value={w}>
                {w}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={filters.type || "ALL"}
          onValueChange={(v) => set("type", v === "ALL" ? "" : (v as ClientsFilters["type"]))}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="All Types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Types</SelectItem>
            <SelectItem value="INDIVIDUAL">Individual</SelectItem>
            <SelectItem value="ORGANIZATION">Organization</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.unpaid || "ALL"}
          onValueChange={(v) => set("unpaid", v === "ALL" ? "" : (v as ClientsFilters["unpaid"]))}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Status</SelectItem>
            <SelectItem value="HAS">Has unpaid invoices</SelectItem>
            <SelectItem value="NONE">No unpaid invoices</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.minDebt === null ? "ALL" : String(filters.minDebt)}
          onValueChange={(v) => set("minDebt", v === "ALL" ? null : Number(v))}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All Amounts" />
          </SelectTrigger>
          <SelectContent>
            {MIN_DEBT_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};
