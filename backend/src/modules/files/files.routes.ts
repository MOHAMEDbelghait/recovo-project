import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validateParams } from "../../middlewares/validate.middleware.js";
import {
  acceptSingleFile,
  downloadCreanceDocument,
  uploadCreanceDocument,
} from "./files.controller.js";
import {
  CreanceDocumentDownloadParamsSchema,
  CreanceDocumentUploadParamsSchema,
} from "./files.types.js";

const router = Router();

// No role gate exists in this project (rule 7/9); the per-créance assignment
// check runs inside FilesService for both endpoints below.
router.use(protect);

/**
 * Idempotency (rule 17): documents are not financial resources, so no
 * Idempotency-Key is required — each upload is stored under a freshly generated
 * file id, meaning a retried request can never overwrite or corrupt an existing
 * document.
 */
router.post(
  "/creances/:creanceId/documents",
  validateParams(CreanceDocumentUploadParamsSchema),
  acceptSingleFile,
  uploadCreanceDocument,
);

router.get(
  "/creances/:creanceId/documents/:fileId/:fileName",
  validateParams(CreanceDocumentDownloadParamsSchema),
  downloadCreanceDocument,
);

export const FilesRoutes = router;
