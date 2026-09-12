import * as React from "react";
import { cn } from "@/lib/utils";

export function PageContainer({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="page-container" className={cn("mx-auto w-full max-w-[1600px] space-y-6", className)} {...props} />;
}

export function PageHeader({ className, ...props }: React.ComponentProps<"header">) {
  return <header data-slot="page-header" className={cn("flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between", className)} {...props} />;
}

export function PageHeaderContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="page-header-content" className={cn("min-w-0 space-y-1", className)} {...props} />;
}

export function PageTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return <h1 data-slot="page-title" className={cn("page-title", className)} {...props} />;
}

export function PageDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="page-description" className={cn("helper-text max-w-3xl", className)} {...props} />;
}

export function PageActions({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="page-actions" className={cn("flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end", className)} {...props} />;
}

export function Section({ className, ...props }: React.ComponentProps<"section">) {
  return <section data-slot="page-section" className={cn("space-y-4", className)} {...props} />;
}

export function SectionHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="section-header" className={cn("flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between", className)} {...props} />;
}

export function SectionTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 data-slot="section-title" className={cn("section-title", className)} {...props} />;
}

export function ActionGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="action-group" className={cn("flex flex-wrap items-center gap-2", className)} {...props} />;
}
