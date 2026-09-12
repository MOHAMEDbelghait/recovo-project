"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FileUpload } from "@/components/ui/file-upload";
import { importBillingFile, type BillingImportResult } from "@/lib/api/billing-import";
import { useLocale } from "@/lib/i18n/locale-context";
import { ApiError } from "@/types/api";

interface ImportExcelDialogProps {
  onResult?: (result: BillingImportResult) => void;
  onError?: (message: string) => void;
}

export const ImportExcelDialog = ({ onResult, onError }: ImportExcelDialogProps) => {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setFile(null);
      setError(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const mutation = useMutation({
    mutationFn: importBillingFile,
    onSuccess: (summary) => {
      toast.success(
        t("importExcel.successToast", {
          created: summary.creancesCreated,
          updated: summary.creancesUpdated,
          skipped: summary.recordsSkipped,
        }),
      );
      onResult?.(summary);
      queryClient.invalidateQueries({ queryKey: ["creances"] });
      queryClient.invalidateQueries({ queryKey: ["creance"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["client"] });
      queryClient.invalidateQueries({ queryKey: ["account"] });
      queryClient.invalidateQueries({ queryKey: ["creances", "assignment-summary"] });
      handleOpenChange(false);
    },
    onError: (err) => {
      const message = err instanceof ApiError ? err.message : t("importExcel.failToast");
      setError(message);
      onError?.(message);
    },
  });

  const handleSubmit = () => {
    if (!file) return;
    setError(null);
    mutation.mutate(file);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button className="h-9 gap-2 rounded-full bg-red-600 hover:bg-red-700">
          <Upload className="size-4" />
          {t("importExcel.trigger")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("importExcel.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("importExcel.dialogDescription")}</DialogDescription>
        </DialogHeader>

        <FileUpload
          ref={inputRef}
          label={t("importExcel.fileRequirements")}
          accept=".xlsx,.csv"
          error={error}
          onChange={(e) => {
            setError(null);
            setFile(e.target.files?.[0] ?? null);
          }}
        />

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={mutation.isPending}>
            {t("common.cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={!file || mutation.isPending} className="gap-2">
            {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
            {t("importExcel.upload")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
