import type { NextFunction, Response } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { AppError } from "../../utils/AppError.js";
import { logger } from "../../utils/logger.js";
import { FilesService } from "./files.service.js";
import type {
  CreanceDocumentDownloadParams,
  CreanceDocumentUploadParams,
} from "./files.types.js";

const UPLOAD_FIELD_NAME = "file";

/**
 * Uploads are buffered in memory and forwarded straight to SeaweedFS — nothing
 * touches this server's disk, which makes the size cap the only backpressure
 * available.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_SIZE_BYTES, files: 1 },
});

/**
 * Wraps multer so its own errors surface as AppError instead of reaching the
 * error middleware as unexpected 500s.
 */
export const acceptSingleFile = (req: AuthRequest, res: Response, next: NextFunction) =>
  upload.single(UPLOAD_FIELD_NAME)(req, res, (err: unknown) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      const limitMb = Math.floor(env.MAX_UPLOAD_SIZE_BYTES / (1024 * 1024));
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? `File is too large. The maximum upload size is ${limitMb} MB.`
          : `Send exactly one file in the "${UPLOAD_FIELD_NAME}" field.`;

      return next(new AppError(message, 400));
    }

    next(err);
  });

/**
 * RFC 5987: modern clients get the original (possibly non-ASCII) name, older
 * ones fall back to a transliterated ASCII version.
 */
const contentDisposition = (fileName: string): string => {
  const asciiFallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
};

export const uploadCreanceDocument = async (req: AuthRequest, res: Response) => {
  const { creanceId } = req.params as unknown as CreanceDocumentUploadParams;
  const file = req.file;

  if (!file) {
    throw new AppError(`A file is required in the "${UPLOAD_FIELD_NAME}" field.`, 400);
  }

  await FilesService.assertCreanceDocumentAccess(creanceId, req.user!.userId);

  const { filerPath, fileId, fileName } = FilesService.newCreanceDocumentPath(
    creanceId,
    file.originalname,
  );
  await FilesService.uploadFile(filerPath, file.buffer, file.mimetype);

  res.status(201).json({
    success: true,
    data: {
      path: filerPath,
      fileId,
      fileName,
      contentType: file.mimetype,
      size: file.size,
    },
  });
};

export const downloadCreanceDocument = async (req: AuthRequest, res: Response) => {
  const { creanceId, fileId, fileName } =
    req.params as unknown as CreanceDocumentDownloadParams;

  await FilesService.assertCreanceDocumentAccess(creanceId, req.user!.userId);

  const { stream, contentType, contentLength } = await FilesService.downloadFile(
    FilesService.buildCreanceDocumentPath(creanceId, fileId, fileName),
  );

  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Disposition", contentDisposition(fileName));
  if (contentLength !== undefined) res.setHeader("Content-Length", contentLength);

  // Response headers are already flushed once piping starts, so a mid-stream
  // failure cannot be turned into a JSON error — the connection is torn down.
  stream.on("error", (err: Error) => {
    logger.error(`Streaming a créance document to the client failed: ${err.message}`, {
      creanceId,
      fileId,
    });
    res.destroy(err);
  });

  stream.pipe(res);
};
