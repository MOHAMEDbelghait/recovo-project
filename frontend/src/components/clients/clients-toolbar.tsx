"use client";

import { Building2, DollarSign, Download, FileText, Filter, MapPin, Palette, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ColumnVisibilityMenu } from "@/components/clients/column-visibility-menu";
import { ImportExcelDialog } from "@/components/clients/import-excel-dialog";
import { can } from "@/lib/auth/permissions";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";
import { DEFAULT_FILTERS, type ClientsFilters } from "@/lib/clients-filters";
import type { ColumnVisibilityState } from "@tanstack/react-table";
import type { UserRole } from "@/types/user";
import { cn } from "@/lib/utils";

const MIN_DEBT_OPTIONS = [
  { value: "ALL", label: "All Amounts" },
  { value: "100000", label: "> 100,000 DZD" },
  { value: "500000", label: "> 500,000 DZD" },
  { value: "1000000", label: "> 1,000,000 DZD" },
];

const TYPE_LABELS: Record<string, string> = { ALL: "All Types", INDIVIDUAL: "Individual", ORGANIZATION: "Organization" };
const UNPAID_LABELS: Record<string, string> = { ALL: "All Status", HAS: "Has Unpaid", NONE: "No Unpaid" };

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

/** Pill-shaped filter trigger: icon + label + bold current value, matching the mockups. Radix's
 * SelectValue is deliberately not used here — it only renders the matched SelectItem's own
 * children, not this icon+label+bold compound layout, so the trigger content is built by hand
 * while the underlying Select still owns `value`/`onValueChange` normally. */
const FilterPill = ({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
}) => (
  <span className="flex items-center gap-1.5">
    <Icon className="size-4 text-muted-foreground" />
    <span className="text-muted-foreground">{label}:</span>
    <span className="font-semibold">{value}</span>
  </span>
);

const pillTrigger = "rounded-full border bg-background px-3.5 h-9 shadow-none";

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

  const activeFilterCount = [filters.wilaya, filters.type, filters.unpaid, filters.minDebt !== null, filters.search]
    .filter(Boolean).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-red-600" />
          <Input
            placeholder="Search custcode, name, wilaya..."
            className="h-9 rounded-full border bg-background pl-9"
            value={filters.search}
            onChange={(e) => set("search", e.target.value)}
          />
        </div>

        <Button
          variant="outline"
          onClick={onColorsToggle}
          className={cn(
            "h-9 gap-2 rounded-full",
            colorsEnabled && "border-red-300 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-600 dark:bg-red-950/30",
          )}
        >
          <Palette className="size-4" />
          Colors: {colorsEnabled ? "ON" : "OFF"}
        </Button>

        <Button
          variant="outline"
          onClick={() => onFiltersChange(DEFAULT_FILTERS)}
          className="h-9 gap-2 rounded-full"
          title="Clear all filters"
        >
          <Filter className="size-4" />
          All Clients
          {activeFilterCount > 0 && (
            <span className="flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-semibold text-white">
              {activeFilterCount}
            </span>
          )}
        </Button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {can(role, "IMPORT_EXCEL") && <ImportExcelDialog />}
          {can(role, "EXPORT") && (
            <Button variant="outline" onClick={onExport} className="h-9 gap-2 rounded-full">
              <Download className="size-4" />
              Export
            </Button>
          )}
          <ColumnVisibilityMenu visibility={columnVisibility} onChange={onColumnVisibilityChange} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.wilaya || "ALL"} onValueChange={(v) => set("wilaya", v === "ALL" ? "" : v)}>
          <SelectTrigger className={pillTrigger}>
            <FilterPill icon={MapPin} label="Wilaya" value={filters.wilaya || "All Wilayas"} />
          </SelectTrigger>
          <SelectContent position="popper">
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
          <SelectTrigger className={pillTrigger}>
            <FilterPill icon={Building2} label="Type" value={TYPE_LABELS[filters.type || "ALL"]} />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="ALL">All Types</SelectItem>
            <SelectItem value="INDIVIDUAL">Individual</SelectItem>
            <SelectItem value="ORGANIZATION">Organization</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.unpaid || "ALL"}
          onValueChange={(v) => set("unpaid", v === "ALL" ? "" : (v as ClientsFilters["unpaid"]))}
        >
          <SelectTrigger className={pillTrigger}>
            <FilterPill icon={FileText} label="Unpaid Invoices" value={UNPAID_LABELS[filters.unpaid || "ALL"]} />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="ALL">All Status</SelectItem>
            <SelectItem value="HAS">Has unpaid invoices</SelectItem>
            <SelectItem value="NONE">No unpaid invoices</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.minDebt === null ? "ALL" : String(filters.minDebt)}
          onValueChange={(v) => set("minDebt", v === "ALL" ? null : Number(v))}
        >
          <SelectTrigger className={pillTrigger}>
            <FilterPill
              icon={DollarSign}
              label="Min Debt"
              value={MIN_DEBT_OPTIONS.find((o) => o.value === (filters.minDebt === null ? "ALL" : String(filters.minDebt)))?.label ?? "All Amounts"}
            />
          </SelectTrigger>
          <SelectContent position="popper">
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
