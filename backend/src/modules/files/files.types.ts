import type { Readable } from "node:stream";
import { z } from "zod";

/**
 * File names come back in on the download route and are turned into a filer
 * path, so anything that could escape the créance's own prefix — separators,
 * traversal segments, control characters — is rejected outright.
 */
const FileNameSchema = z
  .string()
  .min(1)
  .max(255)
  .refine((value) => !/[/\\]/.test(value), "File name must not contain path separators.")
  // eslint-disable-next-line no-control-regex
  .refine((value) => !/[\u0000-\u001f]/.test(value), "File name contains invalid characters.")
  .refine((value) => !value.includes(".."), "File name must not contain '..'.");

export const CreanceDocumentUploadParamsSchema = z.object({
  creanceId: z.string().uuid(),
});

export const CreanceDocumentDownloadParamsSchema = z.object({
  creanceId: z.string().uuid(),
  fileId: z.string().uuid(),
  fileName: FileNameSchema.optional(),
});

export type CreanceDocumentUploadParams = z.infer<typeof CreanceDocumentUploadParamsSchema>;
export type CreanceDocumentDownloadParams = z.infer<typeof CreanceDocumentDownloadParamsSchema>;

export interface CreanceDocumentResponse {
  id: string;
  creanceId: string;
  originalFilename: string;
  contentType: string;
  size: number;
  uploadedByUserId: string | null;
  uploadedBy: {
    id: string;
    username: string;
  } | null;
  createdAt: string;
}

export interface StoredFile {
  filerPath: string;
  fileId: string;
  fileName: string;
}

export interface DownloadedFile {
  stream: Readable;
  contentType: string;
  contentLength?: number;
}
