"use client";

import { useMemo, useState } from "react";
import { flexRender, type ColumnPinningState } from "@tanstack/react-table";
import { useLegacyTable, getCoreRowModel, getSortedRowModel } from "@tanstack/react-table/legacy";
import { GripVertical } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { ColumnPrefs } from "@/hooks/use-column-prefs";
import { buildClientColumns, FROZEN_COLUMN_IDS } from "@/components/clients/columns";
import type { ClientTableRow } from "@/types/clients-table";

const PINNING: ColumnPinningState = { start: FROZEN_COLUMN_IDS, end: [] };

interface ClientsTableProps {
  rows: ClientTableRow[];
  colorsEnabled: boolean;
  prefs: ColumnPrefs;
  setColumnOrder: (order: string[]) => void;
}

export const ClientsTable = ({ rows, colorsEnabled, prefs, setColumnOrder }: ClientsTableProps) => {
  const columns = useMemo(() => buildClientColumns(colorsEnabled), [colorsEnabled]);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const table = useLegacyTable({
    data: rows,
    columns,
    getRowId: (row) => row.creance.id,
    state: {
      columnOrder: prefs.columnOrder,
      columnVisibility: prefs.columnVisibility,
      columnPinning: PINNING,
    },
    onColumnOrderChange: (updater) =>
      setColumnOrder(typeof updater === "function" ? updater(prefs.columnOrder) : updater),
    // Visibility is only ever changed externally via the "More Titles" menu (see clients-toolbar.tsx),
    // never from inside the table itself — state is controlled, no internal setter needed here.
    onColumnVisibilityChange: () => {},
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

  const stickyStyle = (isPinned: false | "start" | "end", pinnedOffset: number) => {
    if (!isPinned) return undefined;
    return {
      position: "sticky" as const,
      left: pinnedOffset,
      zIndex: 1,
      background: "var(--background)",
    };
  };

  return (
    <div className="overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const isPinned = header.column.getIsPinned();
                const draggable = !isPinned;
                return (
                  <TableHead
                    key={header.id}
                    draggable={draggable}
                    onDragStart={() => draggable && setDraggingId(header.column.id)}
                    onDragOver={(e) => draggable && e.preventDefault()}
                    onDrop={() => draggable && draggingId && reorder(draggingId, header.column.id)}
                    onDragEnd={() => setDraggingId(null)}
                    style={stickyStyle(isPinned, header.column.getStart("start"))}
                    className={cn("whitespace-nowrap bg-background", draggable && "cursor-grab select-none")}
                  >
                    <span className="inline-flex items-center gap-1">
                      {draggable && <GripVertical className="size-3 text-muted-foreground" />}
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </span>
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
                No accounts match the current filters.
              </TableCell>
            </TableRow>
          )}
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => {
                const isPinned = cell.column.getIsPinned();
                return (
                  <TableCell
                    key={cell.id}
                    style={stickyStyle(isPinned, cell.column.getStart("start"))}
                    className={cn("whitespace-nowrap", isPinned && "bg-background")}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
