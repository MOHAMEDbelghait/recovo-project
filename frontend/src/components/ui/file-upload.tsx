"use client";

import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface FileUploadProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> {
  error?: string | null;
}

export const FileUpload = forwardRef<HTMLInputElement, FileUploadProps>(({ className, error, ...props }, ref) => (
  <div className={cn("space-y-2", className)}>
    <input
      ref={ref}
      type="file"
      className="block w-full text-sm text-muted-foreground file:me-4 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground hover:file:bg-muted/80 disabled:opacity-50"
      {...props}
    />
    {error && <p className="text-sm text-destructive">{error}</p>}
  </div>
));
FileUpload.displayName = "FileUpload";
