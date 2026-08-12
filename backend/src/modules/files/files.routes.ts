import { Router } from "express";
import { validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import { pageSizeSchema } from "../../utils/pagination.js";
import {
  acceptSingleFile,
  downloadCreanceDocument,
  listCreanceDocuments,
  uploadCreanceDocument,
} from "./files.controller.js";
import {
  CreanceDocumentDownloadParamsSchema,
  CreanceDocumentUploadParamsSchema,
} from "./files.types.js";

// Must be initialized with mergeParams: true so parent route params (like :creanceId)
// are accessible inside this sub-router (req.params.creanceId).
const router = Router({ mergeParams: true });

// GET /api/creances/:creanceId/documents — list existing documents for this créance.
// Placed before the /:fileId routes to avoid ambiguity.
router.get(
  "/",
  validateParams(CreanceDocumentUploadParamsSchema),
  validateQuery(pageSizeSchema),
  listCreanceDocuments,
);

/**
 * Idempotency (rule 17): documents are not financial resources, so no
 * Idempotency-Key is required — each upload is stored under a freshly generated
 * file id, meaning a retried request can never overwrite or corrupt an existing
 * document.
 */
router.post(
  "/",
  validateParams(CreanceDocumentUploadParamsSchema),
  acceptSingleFile,
  uploadCreanceDocument,
);

router.get(
  "/:fileId",
  validateParams(CreanceDocumentDownloadParamsSchema),
  downloadCreanceDocument,
);

router.get(
  "/:fileId/:fileName",
  validateParams(CreanceDocumentDownloadParamsSchema),
  downloadCreanceDocument,
);

export const filesRoutes = router;
