import type { NextFunction, Response } from "express";
import multer from "multer";
import path from "node:path";
import { env } from "../../config/env.js";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { AppError } from "../../utils/AppError.js";
import { PaymentImportService } from "./payment-import.service.js";

const UPLOAD_FIELD_NAME = "file";
const PAYMENT_EXTENSIONS = [".csv", ".xlsx"];
const PAYMENT_MIME_TYPES = [
  "text/csv",
  "text/plain",
  "application/csv",
  "application/vnd.ms-excel", // some Windows CSV uploads arrive as this
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",  // generic fallback for browser/tools
];

/**
 * Buffer the uploaded CSV in memory. Payment files are expected to be small
 * (daily POS extracts), so memory storage is acceptable and keeps the server
 * stateless (same convention as the billing import controller).
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    const isPayment =
      PAYMENT_EXTENSIONS.includes(path.extname(file.originalname).toLowerCase());
    const acceptableMime = PAYMENT_MIME_TYPES.includes(file.mimetype);
    if (!isPayment || !acceptableMime) {
      return callback(
        new AppError(
          "Only .csv and .xlsx payment files are accepted.",
          400,
        ),
      );
    }
    callback(null, true);
  },
});

/**
 * Wraps multer so its own errors surface as AppError instead of unexpected
 * 500s in the global error middleware.
 */
export const acceptPaymentFile = (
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

export const importPaymentFile = async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    throw new AppError(
      `A .csv or .xlsx payment file is required in the "${UPLOAD_FIELD_NAME}" field.`,
      400,
    );
  }

  const summary = await PaymentImportService.importPaymentFile(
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
