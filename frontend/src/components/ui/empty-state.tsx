import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  bordered?: boolean;
}

export function EmptyState({ icon: Icon, title, description, action, className, bordered = true }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl p-6 text-center",
        bordered && "border bg-card",
        className,
      )}
    >
      {Icon && <Icon aria-hidden="true" className="size-10 text-muted-foreground/60" />}
      <h3 className={cn("text-base font-semibold", Icon ? "mt-4" : "mt-0")}>{title}</h3>
      {description && <p className="mt-1 max-w-xs text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
