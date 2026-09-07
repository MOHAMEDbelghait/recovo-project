import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Readable } from "node:stream";
import axios from "axios";
import FormData from "form-data";
import { AppDataSource } from "../../config/data-source.js";
import { seaweed } from "../../config/seaweed.js";
import { Document } from "../../entities/Document.js";
import { AppError } from "../../utils/AppError.js";
import { logger } from "../../utils/logger.js";
import type { CreanceDocumentResponse, DownloadedFile, StoredFile } from "./files.types.js";

const CREANCE_DOCUMENTS_PREFIX = "creances";
const CREANCE_DOCUMENTS_SEGMENT = "documents";
const DEFAULT_CONTENT_TYPE = "application/octet-stream";
const MAX_FILE_NAME_LENGTH = 255;

const documentRepo = () => AppDataSource.getRepository(Document);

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

const uploadFile = async (
  filerPath: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> => {
  const form = new FormData();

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

const saveDocumentRecord = async (input: {
  id: string;
  creanceId: string;
  filerPath: string;
  originalFilename: string;
  contentType: string;
  size: number;
  uploadedByUserId: string;
}): Promise<Document> => {
  const doc = documentRepo().create({
    id: input.id,
    creanceId: input.creanceId,
    filerPath: input.filerPath,
    originalFilename: input.originalFilename,
    contentType: input.contentType,
    size: input.size,
    uploadedByUserId: input.uploadedByUserId,
  });
  return await documentRepo().save(doc);
};

const getDocumentRecord = async (
  fileId: string,
  creanceId: string,
): Promise<Document | null> => {
  return await documentRepo().findOne({
    where: { id: fileId, creanceId },
  });
};

const listCreanceDocuments = async (
  creanceId: string,
  page: number,
  limit: number,
): Promise<{ items: CreanceDocumentResponse[]; page: number; limit: number; total: number }> => {
  const [documents, total] = await documentRepo().findAndCount({
    where: { creanceId },
    relations: { uploadedByUser: true },
    select: {
      id: true,
      creanceId: true,
      originalFilename: true,
      contentType: true,
      size: true,
      uploadedByUserId: true,
      uploadedByUser: {
        id: true,
        username: true,
      },
      createdAt: true,
    },
    order: { createdAt: "DESC" },
    skip: (page - 1) * limit,
    take: limit,
  });
  const items = documents.map((document) => ({
    id: document.id,
    creanceId: document.creanceId,
    originalFilename: document.originalFilename,
    contentType: document.contentType,
    size: document.size,
    uploadedByUserId: document.uploadedByUserId,
    uploadedBy: document.uploadedByUser
      ? {
          id: document.uploadedByUser.id,
          username: document.uploadedByUser.username,
        }
      : null,
    createdAt: document.createdAt.toISOString(),
  }));

  return { items, page, limit, total };
};

export const FilesService = {
  buildCreanceDocumentPath,
  newCreanceDocumentPath,
  uploadFile,
  downloadFile,
  saveDocumentRecord,
  getDocumentRecord,
  listCreanceDocuments,
};
