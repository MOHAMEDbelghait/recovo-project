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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { importPaymentFile } from "@/lib/api/payments";
import { useLocale } from "@/lib/i18n/locale-context";
import { cn } from "@/lib/utils";
import { ApiError } from "@/types/api";
import type { PaymentImportResult, PaymentImportStatus } from "@/types/payment";
import type { MessageKey } from "@/lib/i18n/t";

const EXPECTED_FILENAME = /^FI119_TRAITE_POS_\d{8}\.csv$/i;

export const statusTone: Record<PaymentImportStatus, string> = {
  SUCCESS:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300",
  PARTIAL:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
  FAILED:
    "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
};

export const statusLabelKeys: Record<PaymentImportStatus, MessageKey> = {
  SUCCESS: "paymentImport.statusLabels.SUCCESS",
  PARTIAL: "paymentImport.statusLabels.PARTIAL",
  FAILED: "paymentImport.statusLabels.FAILED",
};

const isValidPaymentFilename = (name: string) => EXPECTED_FILENAME.test(name);

const ResultField = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-4 py-2 text-sm">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-medium">{value}</span>
  </div>
);

interface PaymentImportDialogProps {
  onResult?: (result: PaymentImportResult) => void;
  onError?: (message: string) => void;
}

export const PaymentImportDialog = ({ onResult, onError }: PaymentImportDialogProps) => {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaymentImportResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setFile(null);
      setError(null);
      setResult(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleSelect = (selected: File | null) => {
    setFile(selected);
    setError(null);
    setResult(null);
    if (selected && !isValidPaymentFilename(selected.name)) {
      setError(t("paymentImport.filenameHint"));
    }
  };

  const mutation = useMutation({
    mutationFn: importPaymentFile,
    onSuccess: (data) => {
      setResult(data);
      onResult?.(data);
      queryClient.invalidateQueries({ queryKey: ["account"] });
      queryClient.invalidateQueries({ queryKey: ["account-payments"] });
      toast.success(t("paymentImport.successToast"));
    },
    onError: (err) => {
      const message = err instanceof ApiError ? err.message : t("paymentImport.errorToast");
      setError(message);
      onError?.(message);
    },
  });

  const handleSubmit = () => {
    if (!file) return;
    if (!isValidPaymentFilename(file.name)) {
      setError(t("paymentImport.filenameHint"));
      return;
    }
    setError(null);
    setResult(null);
    mutation.mutate(file);
  };

  const canSubmit = file && !mutation.isPending && isValidPaymentFilename(file.name);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button className="h-9 gap-2 rounded-full bg-red-600 hover:bg-red-700">
          <Upload className="size-4" />
          {t("paymentImport.title")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("paymentImport.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("paymentImport.dialogDescription")}</DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!result ? (
          <>
            <p className="text-xs text-muted-foreground">{t("paymentImport.filenameHint")}</p>
            <input
              ref={inputRef}
              type="file"
              accept=".csv"
              onChange={(e) => handleSelect(e.target.files?.[0] ?? null)}
              className="block w-full text-sm file:me-4 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium"
            />
          </>
        ) : (
          <div className="rounded-xl border bg-card p-5 text-sm">
            <h3 className="mb-3 font-semibold">{t("paymentImport.resultTitle")}</h3>
            <ResultField label={t("paymentImport.file")} value={result.filename} />
            <ResultField label={t("paymentImport.date")} value={result.fileDate} />
            <ResultField
              label={t("paymentImport.status")}
              value={
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                    statusTone[result.status],
                  )}
                >
                  {t(statusLabelKeys[result.status])}
                </span>
              }
            />
            <ResultField label={t("paymentImport.recordsProcessed")} value={String(result.recordsProcessed)} />
            <ResultField label={t("paymentImport.recordsImported")} value={String(result.recordsImported)} />
            <ResultField label={t("paymentImport.recordsUnmatched")} value={String(result.recordsUnmatched)} />
            <ResultField label={t("paymentImport.recordsFailed")} value={String(result.recordsFailed)} />
            <ResultField
              label={t("paymentImport.recordsWithoutActiveCreance")}
              value={String(result.recordsWithoutActiveCreance)}
            />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={mutation.isPending}>
            {t("common.cancel")}
          </Button>
          {!result && (
            <Button onClick={handleSubmit} disabled={!canSubmit} className="gap-2">
              {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
              {mutation.isPending ? t("paymentImport.uploading") : t("paymentImport.upload")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
