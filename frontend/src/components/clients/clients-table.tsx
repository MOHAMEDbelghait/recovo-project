"use client";

import { useMemo, useState } from "react";
import { flexRender, type ColumnPinningState } from "@tanstack/react-table";
import { useLegacyTable, getCoreRowModel, getSortedRowModel } from "@tanstack/react-table/legacy";
import { GripVertical } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { ColumnPrefs } from "@/hooks/use-column-prefs";
import { buildClientColumns, FROZEN_COLUMN_IDS } from "@/components/clients/columns";
import { useLocale } from "@/lib/i18n/locale-context";
import type { ClientTableRow } from "@/types/clients-table";

const PINNING: ColumnPinningState = { start: FROZEN_COLUMN_IDS, end: [] };

interface ClientsTableProps {
  rows: ClientTableRow[];
  colorsEnabled: boolean;
  prefs: ColumnPrefs;
  setColumnOrder: (order: string[]) => void;
  setColumnSizing: (updater: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>)) => void;
}

export const ClientsTable = ({ rows, colorsEnabled, prefs, setColumnOrder, setColumnSizing }: ClientsTableProps) => {
  const { t } = useLocale();
  const columns = useMemo(() => buildClientColumns(colorsEnabled, t), [colorsEnabled, t]);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const table = useLegacyTable({
    data: rows,
    columns,
    getRowId: (row) => row.creance.id,
    state: {
      columnOrder: prefs.columnOrder,
      columnVisibility: prefs.columnVisibility,
      columnSizing: prefs.columnSizing,
      columnPinning: PINNING,
    },
    onColumnOrderChange: (updater) =>
      setColumnOrder(typeof updater === "function" ? updater(prefs.columnOrder) : updater),
    // Visibility is only ever changed externally via the "More Titles" menu (see clients-toolbar.tsx),
    // never from inside the table itself — state is controlled, no internal setter needed here.
    onColumnVisibilityChange: () => {},
    onColumnSizingChange: (updater) =>
      setColumnSizing(typeof updater === "function" ? updater(prefs.columnSizing) : updater),
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const reorder = (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    if (FROZEN_COLUMN_IDS.includes(draggedId) || FROZEN_COLUMN_IDS.includes(targetId)) return;
    const order = [...prefs.columnOrder];
    const from = order.indexOf(draggedId);
    const to = order.indexOf(targetId);
    if (from === -1 || to === -1) return;
    order.splice(from, 1);
    order.splice(to, 0, draggedId);
    setColumnOrder(order);
  };

  // Explicit pixel widths on every header/cell — not just cosmetic. TanStack's sticky-offset math
  // for pinned columns (getStart) is derived from this same size model, so if the rendered width
  // didn't match it (e.g. left to auto-size from content), the frozen columns' offsets would drift
  // and they'd visually misbehave during horizontal scroll.
  const cellStyle = (isPinned: false | "start" | "end", pinnedOffset: number, size: number, background: string) => ({
    width: size,
    minWidth: size,
    maxWidth: size,
    ...(isPinned && {
      position: "sticky" as const,
      left: pinnedOffset,
      zIndex: 1,
      background,
      // Promotes the sticky cell to its own compositor layer so its background stays perfectly
      // synced with the scroll offset — without this, fast-scrolling non-pinned cells can
      // repaint a frame ahead of the sticky background, showing their text bleeding through the
      // frozen columns for an instant during active scrolling (not visible once scrolling settles).
      willChange: "transform",
    }),
  });

  const lastFrozenId = FROZEN_COLUMN_IDS[FROZEN_COLUMN_IDS.length - 1];
  // Red right-edge border on the last frozen column marks the frozen/scrollable boundary —
  // color sampled directly from the mockups (frontend-specs/page1_1.png: ~#f49f9f).
  const frozenBoundaryClass = "border-r-2 border-red-300";

  return (
    // overflow-hidden (not overflow-auto) — the base Table component already wraps its <table> in
    // its own overflow-x-auto scroll container, so this outer div never had anything of its own to
    // scroll (its child is width:100%). A redundant nested scroll container is still worth avoiding
    // since it's a second "nearest scrolling ancestor" candidate for position:sticky to resolve
    // against.
    // bg-background is load-bearing, not decorative: <main> has bg-page-background (grey), and
    // nothing between it and the table was opaque, so non-pinned (transparent) cells showed the
    // grey page canvas through while pinned cells stayed pure white via their own inline
    // background — the two column groups visibly disagreed on white.
    // dir="ltr" is deliberate, not a gap: the column headers (custcode, Nom_Compte, cs_type, ...)
    // are literal backend schema field names shown verbatim regardless of UI language (see
    // lib/i18n/messages/en.ts), and the sticky/pinned-column math throughout this file assumes an
    // LTR box model — so this table stays LTR-internal even when the app locale is Arabic, the
    // same convention most enterprise RTL apps use for data-grid tables.
    <div dir="ltr" className="overflow-hidden rounded-md border bg-background">
      {/* border-separate + border-spacing-0: Tailwind's preflight sets border-collapse: collapse on
          every <table>, and position: sticky on <td>/<th> is well-documented as unreliable in
          collapsed-border tables across browsers — it's fine once scrolling settles but the pinned
          cells can lose their independent paint layer during an active scroll, letting the
          scrolling columns' text show through them mid-drag. Separate borders give sticky cells a
          reliable stacking context; border-spacing-0 keeps the collapsed look, no visible gap. */}
      <Table style={{ width: table.getTotalSize() }} className="table-fixed border-separate border-spacing-0">
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const isPinned = header.column.getIsPinned();
                const draggable = !isPinned;
                return (
                  <TableHead
                    key={header.id}
                    onDragOver={(e) => draggable && e.preventDefault()}
                    onDrop={() => draggable && draggingId && reorder(draggingId, header.column.id)}
                    style={cellStyle(isPinned, header.column.getStart("start"), header.getSize(), "var(--table-header)")}
                    className={cn(
                      "relative h-11 border-r bg-table-header px-3 font-semibold text-foreground",
                      header.column.id === lastFrozenId && frozenBoundaryClass,
                    )}
                  >
                    <span className="inline-flex items-center gap-1 overflow-hidden">
                      {draggable && (
                        <span
                          draggable
                          onDragStart={() => setDraggingId(header.column.id)}
                          onDragEnd={() => setDraggingId(null)}
                          className="cursor-grab active:cursor-grabbing"
                        >
                          <GripVertical className="size-3 shrink-0 text-muted-foreground" />
                        </span>
                      )}
                      <span className="truncate">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </span>
                    </span>
                    {header.column.getCanResize() && (
                      <span
                        onMouseDown={header.getResizeHandler()}
                        onTouchStart={header.getResizeHandler()}
                        className={cn(
                          "absolute top-0 right-0 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-red-300",
                          header.column.getIsResizing() && "bg-red-500",
                        )}
                      />
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                {t("clients.noMatch")}
              </TableCell>
            </TableRow>
          )}
          {table.getRowModel().rows.map((row, rowIndex) => {
            const isStriped = rowIndex % 2 === 1;
            const rowBackground = isStriped ? "var(--row-alt)" : "var(--background)";
            return (
              <TableRow key={row.id} className={isStriped ? "bg-row-alt" : undefined}>
                {row.getVisibleCells().map((cell) => {
                  const isPinned = cell.column.getIsPinned();
                  return (
                    <TableCell
                      key={cell.id}
                      style={cellStyle(isPinned, cell.column.getStart("start"), cell.column.getSize(), rowBackground)}
                      className={cn(
                        "truncate border-r px-3 py-3",
                        isPinned && (isStriped ? "bg-row-alt" : "bg-background"),
                        cell.column.id === lastFrozenId && frozenBoundaryClass,
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};
