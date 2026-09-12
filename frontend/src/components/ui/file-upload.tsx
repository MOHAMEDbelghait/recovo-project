"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";

export interface FileUploadProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> {
  error?: string | null;
  label?: ReactNode;
  labelClassName?: string;
}

export const FileUpload = forwardRef<HTMLInputElement, FileUploadProps>(
  ({ className, error, label, labelClassName, id: idProp, "aria-describedby": ariaDescribedByProp, ...props }, ref) => {
    const generatedId = useId();
    const inputId = idProp ?? generatedId;
    const errorId = `${inputId}-error`;
    const describedBy = [ariaDescribedByProp, error ? errorId : undefined].filter(Boolean).join(" ") || undefined;

    return (
      <div className={cn("space-y-2", className)}>
        {label && (
          <Label htmlFor={inputId} className={labelClassName}>
            {label}
          </Label>
        )}
        <input
          ref={ref}
          id={inputId}
          type="file"
          aria-invalid={!!error}
          aria-describedby={describedBy}
          className="block w-full text-sm text-muted-foreground file:me-4 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground hover:file:bg-muted/80 disabled:opacity-50"
          {...props}
        />
        {error && (
          <p id={errorId} className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  },
);
FileUpload.displayName = "FileUpload";
