import * as React from "react";
import { cn } from "@/lib/utils";

export function FilterToolbar({ className, ...props }: React.ComponentProps<"section">) {
  return <section data-slot="filter-toolbar" className={cn("flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:flex-wrap sm:items-center", className)} {...props} />;
}

export function FilterSearch({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="filter-search" className={cn("min-w-0 flex-1 sm:min-w-64", className)} {...props} />;
}

export function FilterGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="filter-group" className={cn("grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center", className)} {...props} />;
}

export function FilterActions({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="filter-actions" className={cn("flex w-full flex-wrap items-center gap-2 sm:ms-auto sm:w-auto", className)} {...props} />;
}
