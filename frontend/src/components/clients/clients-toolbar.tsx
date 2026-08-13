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
import { useLocale } from "@/lib/i18n/locale-context";
import type { ColumnVisibilityState } from "@tanstack/react-table";
import type { UserRole } from "@/types/user";
import { cn } from "@/lib/utils";

// Currency amounts stay in the fixed DZD/en-US numeric format used everywhere else in the table
// (see lib/format.ts) — not natural-language copy, so not run through t().
const MIN_DEBT_OPTIONS = [
  { value: "ALL", labelKey: "clients.allAmounts" as const, display: null },
  { value: "100000", labelKey: null, display: "> 100,000 DZD" },
  { value: "500000", labelKey: null, display: "> 500,000 DZD" },
  { value: "1000000", labelKey: null, display: "> 1,000,000 DZD" },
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
  const { t } = useLocale();
  const set = <K extends keyof ClientsFilters>(key: K, value: ClientsFilters[K]) =>
    onFiltersChange({ ...filters, [key]: value });

  const activeFilterCount = [filters.wilaya, filters.type, filters.unpaid, filters.minDebt !== null, filters.search]
    .filter(Boolean).length;

  const typeLabels: Record<string, string> = {
    ALL: t("clients.allTypes"),
    INDIVIDUAL: t("clients.individual"),
    ORGANIZATION: t("clients.organization"),
  };
  const unpaidLabels: Record<string, string> = {
    ALL: t("clients.allStatus"),
    HAS: t("clients.hasUnpaidShort"),
    NONE: t("clients.noUnpaidShort"),
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72">
          <Search className="absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-red-600" />
          <Input
            placeholder={t("clients.searchPlaceholder")}
            className="h-9 rounded-full border bg-background ps-9"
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
          {colorsEnabled ? t("clients.colorsOn") : t("clients.colorsOff")}
        </Button>

        <Button
          variant="outline"
          onClick={() => onFiltersChange(DEFAULT_FILTERS)}
          className="h-9 gap-2 rounded-full"
          title={t("clients.clearFiltersTitle")}
        >
          <Filter className="size-4" />
          {t("clients.allClients")}
          {activeFilterCount > 0 && (
            <span className="flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-semibold text-white">
              {activeFilterCount}
            </span>
          )}
        </Button>

        <div className="ms-auto flex flex-wrap items-center gap-2">
          {can(role, "IMPORT_EXCEL") && <ImportExcelDialog />}
          {can(role, "EXPORT") && (
            <Button variant="outline" onClick={onExport} className="h-9 gap-2 rounded-full">
              <Download className="size-4" />
              {t("clients.export")}
            </Button>
          )}
          <ColumnVisibilityMenu visibility={columnVisibility} onChange={onColumnVisibilityChange} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.wilaya || "ALL"} onValueChange={(v) => set("wilaya", v === "ALL" ? "" : v)}>
          <SelectTrigger className={pillTrigger}>
            <FilterPill icon={MapPin} label={t("clients.wilayaLabel")} value={filters.wilaya || t("clients.allWilayas")} />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="ALL">{t("clients.allWilayas")}</SelectItem>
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
            <FilterPill icon={Building2} label={t("clients.typeLabel")} value={typeLabels[filters.type || "ALL"]} />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="ALL">{t("clients.allTypes")}</SelectItem>
            <SelectItem value="INDIVIDUAL">{t("clients.individual")}</SelectItem>
            <SelectItem value="ORGANIZATION">{t("clients.organization")}</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.unpaid || "ALL"}
          onValueChange={(v) => set("unpaid", v === "ALL" ? "" : (v as ClientsFilters["unpaid"]))}
        >
          <SelectTrigger className={pillTrigger}>
            <FilterPill icon={FileText} label={t("clients.unpaidLabel")} value={unpaidLabels[filters.unpaid || "ALL"]} />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="ALL">{t("clients.allStatus")}</SelectItem>
            <SelectItem value="HAS">{t("clients.hasUnpaid")}</SelectItem>
            <SelectItem value="NONE">{t("clients.noUnpaid")}</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filters.minDebt === null ? "ALL" : String(filters.minDebt)}
          onValueChange={(v) => set("minDebt", v === "ALL" ? null : Number(v))}
        >
          <SelectTrigger className={pillTrigger}>
            <FilterPill
              icon={DollarSign}
              label={t("clients.minDebtLabel")}
              value={
                MIN_DEBT_OPTIONS.find((o) => o.value === (filters.minDebt === null ? "ALL" : String(filters.minDebt)))
                  ?.display ?? t("clients.allAmounts")
              }
            />
          </SelectTrigger>
          <SelectContent position="popper">
            {MIN_DEBT_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.display ?? t(opt.labelKey!)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};
