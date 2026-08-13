"use client";

import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { creanceDocumentDownloadUrl, uploadCreanceDocument } from "@/lib/api/documents";
import { useLocale } from "@/lib/i18n/locale-context";
import { ApiError } from "@/types/api";
import type { CreanceDocument } from "@/types/document";

export const CreanceDocuments = ({ creanceId }: { creanceId: string }) => {
  const { t } = useLocale();
  const [sessionDocuments, setSessionDocuments] = useState<CreanceDocument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const mutation = useMutation({
    mutationFn: (file: File) => uploadCreanceDocument(creanceId, file),
    onSuccess: (doc) => {
      setSessionDocuments((prev) => [doc, ...prev]);
      toast.success(t("creanceDocuments.uploadedToast", { filename: doc.originalFilename }));
      if (inputRef.current) inputRef.current.value = "";
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t("creanceDocuments.uploadFailed")),
  });

  return (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>{t("creanceDocuments.sessionOnlyNotice")}</AlertDescription>
      </Alert>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          onChange={(e) => {
            setError(null);
            const file = e.target.files?.[0];
            if (file) mutation.mutate(file);
          }}
          className="block flex-1 text-sm file:me-4 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium"
        />
        {mutation.isPending && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
      </div>

      {sessionDocuments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("creanceDocuments.noDocsYet")}</p>
      ) : (
        <ul className="space-y-2">
          {sessionDocuments.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between rounded-md border p-2 text-sm">
              <span className="flex items-center gap-2 truncate">
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{doc.originalFilename}</span>
              </span>
              <Button variant="ghost" size="icon" asChild>
                <a href={creanceDocumentDownloadUrl(creanceId, doc.id, doc.originalFilename)} target="_blank" rel="noreferrer">
                  <Download className="size-4" />
                </a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
