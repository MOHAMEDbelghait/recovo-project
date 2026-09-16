import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PageBackLinkProps {
  href: string;
  label: string;
  className?: string;
}

export function PageBackLink({ href, label, className }: PageBackLinkProps) {
  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className={cn(
        "h-auto w-fit gap-1.5 px-1 py-1 text-sm text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      <Link href={href} className="inline-flex max-w-full items-center" title={label}>
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
        <span className="max-w-[12rem] truncate sm:max-w-[16rem] md:max-w-[24rem]">{label}</span>
      </Link>
    </Button>
  );
}
