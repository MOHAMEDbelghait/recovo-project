import { cn } from "@/lib/utils";

/**
 * Text-based brand mark (no logo asset was supplied) styled to match the mockups' red/white
 * identity — swap for a real <Image> once brand assets are available.
 */
export const BrandLogo = ({ className }: { className?: string }) => (
  <div className={cn("flex items-center gap-2 select-none", className)}>
    <span className="flex size-8 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white">
      R
    </span>
    <span className="text-lg font-bold tracking-tight text-red-600">
      recovo<span className="align-super text-[0.5em]">°</span>
    </span>
  </div>
);
