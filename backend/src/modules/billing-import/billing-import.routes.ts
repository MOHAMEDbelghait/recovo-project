import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { UserRole } from "../../entities/User.js";
import {
  acceptBillingFile,
  importBillingFile,
} from "./billing-import.controller.js";

const router = Router();

// Administrative data-load action, not a collector-facing endpoint (rule 9).
router.use(protect, requireRole(UserRole.SUPER_USER));

/**
 * Idempotency (rule 17): natural uniqueness on Account.custcode — re-uploading
 * the same export updates existing accounts and their billing-owned créance
 * fields (never status, assigned collector, relanceStepIndex, or client link)
 * instead of creating duplicates, so a retried or double-clicked upload is
 * harmless.
 */
router.post("/", acceptBillingFile, importBillingFile);

export const BillingImportRoutes = router;
