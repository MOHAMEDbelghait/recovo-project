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
router.use(protect, requireRole(UserRole.ADMIN, UserRole.SUPER_USER));

/**
 * Idempotency (rule 17): natural uniqueness on Creance.custcode — re-uploading
 * the same export updates existing créances in place (never their status or
 * client link) instead of creating duplicates, so a retried or double-clicked
 * upload is harmless.
 */
router.post("/", acceptBillingFile, importBillingFile);

export const BillingImportRoutes = router;
