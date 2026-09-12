"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileText, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { creanceDocumentDownloadUrl, listCreanceDocuments, uploadCreanceDocument } from "@/lib/api/documents";
import { FileUpload } from "@/components/ui/file-upload";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/loading-states";
import { useLocale } from "@/lib/i18n/locale-context";
import { useTablePageSize } from "@/hooks/use-table-page-size";
import { PaginationControls } from "@/components/recovery/recovery-shared";
import { ApiError } from "@/types/api";
import { formatBytes, formatDate } from "@/lib/format";
import type { CreanceDocument } from "@/types/document";
import type { MessageKey } from "@/lib/i18n/t";

const FILE_TYPE_KEYS: Record<string, MessageKey> = {
  "application/pdf": "creanceDocuments.fileType.pdf" as MessageKey,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "creanceDocuments.fileType.excel" as MessageKey,
  "application/vnd.ms-excel": "creanceDocuments.fileType.excel" as MessageKey,
  "application/msword": "creanceDocuments.fileType.word" as MessageKey,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "creanceDocuments.fileType.word" as MessageKey,
  "text/plain": "creanceDocuments.fileType.text" as MessageKey,
};

const fileTypeKey = (contentType: string): MessageKey | null => {
  if (FILE_TYPE_KEYS[contentType]) return FILE_TYPE_KEYS[contentType];
  if (contentType.startsWith("image/")) return "creanceDocuments.fileType.image" as MessageKey;
  return null;
};

export const CreanceDocuments = ({ creanceId, canUpload = true }: { creanceId: string; canUpload?: boolean }) => {
  const { locale, t } = useLocale();
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("creance-documents", 20);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const documentsQuery = useQuery({
    queryKey: ["creance-documents", creanceId, { page, limit: pageSize }],
    queryFn: () => listCreanceDocuments(creanceId, { page, limit: pageSize }),
    enabled: Boolean(creanceId),
  });
  const documents: CreanceDocument[] = documentsQuery.data?.items ?? [];
  const pagination = documentsQuery.data?.pagination;

  const mutation = useMutation({
    mutationFn: (file: File) => uploadCreanceDocument(creanceId, file),
    onSuccess: (doc) => {
      queryClient.invalidateQueries({ queryKey: ["creance-documents", creanceId] });
      toast.success(t("creanceDocuments.uploadedToast", { filename: doc.originalFilename }));
      if (inputRef.current) inputRef.current.value = "";
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : t("creanceDocuments.uploadFailed")),
  });

  const handleFileChange = (file: File | null) => {
    setError(null);
    if (file) mutation.mutate(file);
  };

  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="flex items-center gap-2">
          <FileUpload
            ref={inputRef}
            label={t("recovery.documents")}
            error={error}
            onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
            className="flex-1"
          />
          {mutation.isPending && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
        </div>
      )}

      {documentsQuery.isLoading ? (
        <ListSkeleton rows={3} />
      ) : documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={t("creanceDocuments.noDocsYet")}
          action={
            canUpload ? (
              <Button size="sm" onClick={() => inputRef.current?.click()}>
                <Upload className="size-4" />
                {t("common.add")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-2">
          {documents.map((doc) => {
            const typeKey = fileTypeKey(doc.contentType);
            const uploaderDisplay = doc.uploadedBy?.username ?? t("creanceDocuments.uploadedByAgent");
            return (
              <li
                key={doc.id}
                className="flex flex-col gap-2 rounded-md border p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium" title={doc.originalFilename}>
                    {doc.originalFilename}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {typeKey ? (
                      <Badge variant="secondary">{t(typeKey)}</Badge>
                    ) : (
                      <Badge variant="secondary">{doc.contentType}</Badge>
                    )}
                    <span>{formatBytes(doc.size, locale)}</span>
                    <span>·</span>
                    <span>{formatDate(doc.createdAt)}</span>
                    <span>·</span>
                    <span>{t("creanceDocuments.uploadedBy", { user: uploaderDisplay })}</span>
                  </div>
                  <Button variant="ghost" size="icon" asChild aria-label={t("creanceDocuments.download")}>
                    <a
                      href={creanceDocumentDownloadUrl(creanceId, doc.id, doc.originalFilename)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Download className="size-4" />
                    </a>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {pagination && pagination.total > 0 && (
        <PaginationControls
          page={pagination.page}
          pageSize={pageSize}
          totalPages={pagination.totalPages}
          hasPrevious={pagination.hasPrevious}
          hasNext={pagination.hasNext}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      )}
    </div>
  );
};
