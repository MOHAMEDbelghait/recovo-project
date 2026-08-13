"use client";

import type { LegacyColumnDef } from "@tanstack/react-table/legacy";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/format";
import { resolveNamePair } from "@/lib/client-name";
import { en } from "@/lib/i18n/messages/en";
import { createTranslator, type Translator } from "@/lib/i18n/t";
import { statusKey } from "@/lib/i18n/role-label";
import type { ClientTableRow } from "@/types/clients-table";

/** Used only for reading .header/.size/.id (never .cell) at module scope — see CLIENT_COLUMN_META
 * and DEFAULT_COLUMN_SIZES below — so which locale's translator it wraps doesn't matter. */
const staticT = createTranslator(en);

/** Cell renderer for columns with no backing backend field yet — see backend/backend-suggestions.md #7. */
const Placeholder = () => <span className="text-muted-foreground">—</span>;

const NameCell = ({ row, index }: { row: ClientTableRow; index: 0 | 1 }) => {
  if (!row.client) return <Skeleton className="h-4 w-24" />;
  return <span className={index === 0 ? "font-semibold" : undefined}>{resolveNamePair(row.client)[index]}</span>;
};

/**
 * Rough visual heuristic for the "Colors: ON" toggle (mockup shows green/red cell backgrounds for
 * unpaid-invoice count and blacklist reason) — no business rule for the exact threshold was
 * specified, so this approximates it: 0-3 unpaid reads as healthy, 4+ as at-risk.
 */
const UNPAID_WARNING_THRESHOLD = 4;

const colorClass = (variant: "good" | "bad" | "neutral", enabled: boolean) => {
  if (!enabled) return "";
  if (variant === "good") return "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400";
  if (variant === "bad") return "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400";
  return "";
};

export const buildClientColumns = (colorsEnabled: boolean, t: Translator = staticT): LegacyColumnDef<ClientTableRow>[] => [
  {
    id: "custcode",
    accessorFn: (row) => row.creance.custcode,
    header: "custcode",
    size: 130,
    cell: ({ row }) => (
      // Routes by clientId, not créance id — there is no GET /creances/:id on the backend
      // (see backend/backend-suggestions.md), only GET /clients/:id, which does return every
      // créance for that client. Deep-linkable/refresh-safe as a result; see the detail page for
      // how the specific créance row is picked out of that response.
      <Link
        href={`/clients/${row.original.creance.clientId}?creance=${row.original.creance.id}`}
        className="font-semibold text-red-600 hover:underline"
      >
        {row.original.creance.custcode}
      </Link>
    ),
  },
  {
    id: "nomCompte",
    header: "Nom_Compte",
    size: 140,
    cell: ({ row }) => <NameCell row={row.original} index={0} />,
  },
  {
    id: "prenomCompte",
    header: "Prenom_Compte",
    size: 140,
    cell: ({ row }) => <NameCell row={row.original} index={1} />,
  },
  {
    id: "wilaya",
    header: "wilaya",
    size: 140,
    cell: ({ row }) => row.original.client?.wilaya ?? (row.original.client === undefined ? <Skeleton className="h-4 w-16" /> : "—"),
  },
  {
    id: "adress",
    header: "Adress",
    size: 220,
    cell: ({ row }) => row.original.client?.address ?? (row.original.client === undefined ? <Skeleton className="h-4 w-32" /> : "—"),
  },
  {
    id: "csType",
    header: "cs_type",
    size: 130,
    cell: ({ row }) => {
      const client = row.original.client;
      if (client === undefined) return <Skeleton className="h-4 w-16" />;
      if (!client) return <Placeholder />;
      return (
        <span className="font-semibold">
          {client.type === "INDIVIDUAL" ? t("clients.individual") : t("clients.organization")}
        </span>
      );
    },
  },
  { id: "custActiveDate", header: "Cust_Active_Date", size: 140, cell: Placeholder },
  { id: "custDeactDate", header: "Cust_Deact_Date", size: 140, cell: Placeholder },
  {
    id: "cardNum",
    header: "Card_Num",
    size: 130,
    cell: ({ row }) => row.original.creance.cardNum ?? "—",
  },
  {
    id: "numRegistre",
    header: "Num_Registre",
    size: 150,
    cell: ({ row }) => {
      const client = row.original.client;
      if (client === undefined) return <Skeleton className="h-4 w-16" />;
      if (!client?.registryNumber) return "—";
      return (
        <Link
          href={`/clients/${row.original.creance.clientId}?creance=${row.original.creance.id}`}
          className="font-semibold text-red-600 hover:underline"
        >
          {client.registryNumber}
        </Link>
      );
    },
  },
  { id: "csGroup", header: "Cs_Group", size: 110, cell: Placeholder },
  { id: "birthdate", header: "Birthdate", size: 120, cell: Placeholder },
  { id: "commercial", header: "Commercial", size: 120, cell: Placeholder },
  { id: "totFacture", header: "Tot_Facture", size: 130, cell: Placeholder },
  {
    id: "totFactureIn",
    accessorFn: (row) => Number(row.creance.amount),
    header: "Tot_Facture_In",
    size: 140,
    cell: ({ row }) => <span className="font-medium">{formatAmount(row.original.creance.amount)}</span>,
  },
  { id: "totFactureDp", header: "Tot_Facture_Dp", size: 130, cell: Placeholder },
  { id: "totFactureCo", header: "Tot_Facture_Co", size: 130, cell: Placeholder },
  { id: "nbreFacturePayer", header: "Nbre_Facture_Payer", size: 150, cell: Placeholder },
  {
    id: "nbreFactureImpayer",
    accessorFn: (row) => row.creance.unpaidInvoiceCount,
    header: "Nbre_Facture_Impayer",
    size: 160,
    cell: ({ row }) => {
      const count = row.original.creance.unpaidInvoiceCount;
      const variant = count >= UNPAID_WARNING_THRESHOLD ? "bad" : "good";
      return (
        <span className={cn("rounded px-2 py-0.5 font-semibold", colorClass(variant, colorsEnabled))}>{count}</span>
      );
    },
  },
  {
    id: "montantEng",
    accessorFn: (row) => Number(row.creance.engagedAmount),
    header: "montant_eng",
    size: 130,
    cell: ({ row }) => formatAmount(row.original.creance.engagedAmount),
  },
  { id: "totalGc", header: "total_gc", size: 110, cell: Placeholder },
  {
    id: "reasonBlacklist",
    accessorFn: (row) => row.creance.blacklistReason ?? "",
    header: "REASON_BLACKLIST",
    size: 180,
    cell: ({ row }) => {
      const reason = row.original.creance.blacklistReason;
      const variant = reason ? "bad" : "good";
      return (
        <span className={cn("rounded px-2 py-0.5 font-semibold", colorClass(variant, colorsEnabled))}>
          {reason ?? t("creanceCard.none")}
        </span>
      );
    },
  },
  { id: "referencesBl", header: "references BL", size: 140, cell: Placeholder },
  {
    id: "status",
    accessorFn: (row) => row.creance.status,
    header: "Status",
    size: 140,
    cell: ({ row }) => <Badge variant="secondary">{t(statusKey(row.original.creance.status))}</Badge>,
  },
];

/** Column ids hidden by default per the product spec, plus every backend-unavailable field. */
export const DEFAULT_HIDDEN_COLUMNS = [
  "csGroup",
  "birthdate",
  "commercial",
  "totFacture",
  "totFactureDp",
  "nbreFacturePayer",
];

export const FROZEN_COLUMN_IDS = ["custcode", "nomCompte", "prenomCompte"];

/** id + label only, for the "More Titles" visibility menu — cheap to build, no need for full column defs. */
export const CLIENT_COLUMN_META: { id: string; label: string }[] = buildClientColumns(false).map((c) => ({
  id: c.id!,
  label: typeof c.header === "string" ? c.header : c.id!,
}));

/**
 * Default pixel width per column, read off each column def's `size`. This is also what makes
 * column pinning render correctly: the sticky offset for a pinned column is computed from
 * TanStack's internal size model, so if the actual rendered `<th>`/`<td>` width doesn't match that
 * model (e.g. left to auto-size from content instead), the sticky offset drifts and pinned columns
 * visually misbehave. clients-table.tsx applies these as explicit inline widths for exactly this
 * reason, and lets the user drag to resize from there (persisted per-user, see use-column-prefs.ts).
 */
export const DEFAULT_COLUMN_SIZES: Record<string, number> = Object.fromEntries(
  buildClientColumns(false).map((c) => [c.id!, c.size ?? 150]),
);
