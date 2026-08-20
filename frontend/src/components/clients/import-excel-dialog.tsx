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
import { importBillingFile } from "@/lib/api/billing-import";
import { useLocale } from "@/lib/i18n/locale-context";
import { ApiError } from "@/types/api";

export const ImportExcelDialog = () => {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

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
      queryClient.invalidateQueries({ queryKey: ["creances"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["client"] });
      setOpen(false);
      setFile(null);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : t("importExcel.failToast"));
    },
  });

  const handleSubmit = () => {
    if (!file) return;
    setError(null);
    mutation.mutate(file);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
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

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm file:me-4 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium"
        />

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={mutation.isPending}>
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
