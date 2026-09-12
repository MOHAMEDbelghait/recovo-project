import * as React from "react";
import { Circle } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatusTone = "neutral" | "information" | "success" | "warning" | "destructive" | "pending" | "in-progress";

const toneClasses: Record<StatusTone, string> = {
  neutral: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  information: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
  success: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  warning: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  destructive: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  pending: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  "in-progress": "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
};

export function StatusBadge({ tone = "neutral", icon, className, children, ...props }: React.ComponentProps<"span"> & { tone?: StatusTone; icon?: React.ReactNode }) {
  return (
    <span data-slot="status-badge" className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", toneClasses[tone], className)} {...props}>
      {icon ?? <Circle aria-hidden="true" className="size-1.5 fill-current" />}
      <span>{children}</span>
    </span>
  );
}
