import type { NextFunction, Response } from "express";
import multer from "multer";
import path from "node:path";
import { env } from "../../config/env.js";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { AppError } from "../../utils/AppError.js";
import { BillingImportService } from "./billing-import.service.js";

const UPLOAD_FIELD_NAME = "file";
const BILLING_EXTENSIONS = [".xlsx", ".csv"];
const BILLING_MIME_TYPES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "application/csv",
  "application/octet-stream", // some browsers/tools upload generic binaries
];

/**
 * The export is buffered in memory and parsed straight from the buffer —
 * nothing touches this server's disk, so the size cap is the only
 * backpressure available.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    const isBilling =
      BILLING_EXTENSIONS.includes(path.extname(file.originalname).toLowerCase()) &&
      BILLING_MIME_TYPES.includes(file.mimetype);
    if (!isBilling) {
      return callback(new AppError("Only .xlsx and .csv billing exports are accepted.", 400));
    }
    callback(null, true);
  },
});

/**
 * Wraps multer so its own errors surface as AppError instead of reaching the
 * error middleware as unexpected 500s.
 */
export const acceptBillingFile = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) =>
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

export const importBillingFile = async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    throw new AppError(
      `A .xlsx or .csv billing export is required in the "${UPLOAD_FIELD_NAME}" field.`,
      400,
    );
  }

  const summary = await BillingImportService.importFile(
    req.file.buffer,
    req.file.originalname,
    {
      userId: req.user!.userId,
      username: req.user!.username,
      ipAddress: req.ip ?? null,
      userAgent: (req.headers["user-agent"] as string | undefined) ?? null,
    },
  );

  res.status(200).json({ success: true, data: summary });
};
