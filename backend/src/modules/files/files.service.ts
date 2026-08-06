import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Readable } from "node:stream";
import axios from "axios";
import FormData from "form-data";
import { AppDataSource } from "../../config/data-source.js";
import { seaweed } from "../../config/seaweed.js";
import { Creance } from "../../entities/Creance.js";
import { AppError } from "../../utils/AppError.js";
import { logger } from "../../utils/logger.js";
import type { DownloadedFile, StoredFile } from "./files.types.js";

const CREANCE_DOCUMENTS_PREFIX = "creances";
const CREANCE_DOCUMENTS_SEGMENT = "documents";
const DEFAULT_CONTENT_TYPE = "application/octet-stream";
const MAX_FILE_NAME_LENGTH = 255;

/**
 * Raw axios/SeaweedFS failures carry internal URLs, headers and stack traces, so
 * they are logged server-side once and replaced with a client-safe AppError
 * before they can reach the controller (rules 4 and 5).
 */
const toStorageError = (
  err: unknown,
  action: "store" | "retrieve",
  filerPath: string,
): AppError => {
  const status = axios.isAxiosError(err) ? err.response?.status : undefined;

  logger.error(`Failed to ${action} a file in object storage`, {
    filerPath,
    status,
    reason: err instanceof Error ? err.message : String(err),
  });

  if (status === 404) {
    return new AppError("The requested file no longer exists in storage.", 404);
  }

  return new AppError("File storage is unavailable. Please try again in a moment.", 502);
};

const sanitizeFileName = (rawName: string): string => {
  const base = path
    .basename(rawName.replace(/\\/g, "/"))
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, "")
    .trim();

  if (!base || base === "." || base === "..") {
    throw new AppError("The uploaded file must have a valid name.", 400);
  }

  return base.slice(0, MAX_FILE_NAME_LENGTH);
};

/**
 * Documents live under a per-upload id directory so the last path segment can
 * stay the untouched original name — that is what lets the download endpoint
 * restore the filename without a metadata table, while two uploads of the same
 * name never collide.
 */
const buildCreanceDocumentPath = (
  creanceId: string,
  fileId: string,
  fileName: string,
): string =>
  `/${CREANCE_DOCUMENTS_PREFIX}/${creanceId}/${CREANCE_DOCUMENTS_SEGMENT}/${fileId}/${encodeURIComponent(fileName)}`;

const newCreanceDocumentPath = (creanceId: string, originalName: string): StoredFile => {
  const fileName = sanitizeFileName(originalName);
  const fileId = randomUUID();

  return { filerPath: buildCreanceDocumentPath(creanceId, fileId, fileName), fileId, fileName };
};

/**
 * A document inherits its parent créance's access boundary: only the user the
 * créance is assigned to may upload or read its files (rule 7). It lives in the
 * service so no endpoint can serve a file without passing through the gate.
 */
const assertCreanceDocumentAccess = async (
  creanceId: string,
  userId: string,
): Promise<void> => {
  const creance = await AppDataSource.getRepository(Creance).findOne({
    where: { id: creanceId, assignedUserId: userId },
    select: { id: true },
  });

  // Deliberately 404 rather than 403: a user must not be able to probe for the
  // existence of créances assigned to someone else.
  if (!creance) {
    throw new AppError("Créance not found.", 404);
  }
};

const uploadFile = async (
  filerPath: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> => {
  const form = new FormData();

  // The filer derives the stored name and mime type from the multipart part, so
  // both must mirror the path we are writing to.
  form.append("file", buffer, {
    filename: decodeURIComponent(path.posix.basename(filerPath)),
    contentType: contentType || DEFAULT_CONTENT_TYPE,
  });

  try {
    await seaweed.post(filerPath, form, { headers: form.getHeaders() });
  } catch (err) {
    throw toStorageError(err, "store", filerPath);
  }
};

const downloadFile = async (filerPath: string): Promise<DownloadedFile> => {
  try {
    const response = await seaweed.get<Readable>(filerPath, { responseType: "stream" });
    const contentLength = Number(response.headers["content-length"]);

    return {
      stream: response.data,
      contentType: (response.headers["content-type"] as string | undefined) ?? DEFAULT_CONTENT_TYPE,
      contentLength: Number.isFinite(contentLength) ? contentLength : undefined,
    };
  } catch (err) {
    throw toStorageError(err, "retrieve", filerPath);
  }
};

export const FilesService = {
  assertCreanceDocumentAccess,
  buildCreanceDocumentPath,
  newCreanceDocumentPath,
  uploadFile,
  downloadFile,
};
