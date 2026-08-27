import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { UserRole } from "../../entities/User.js";
import {
  acceptPaymentFile,
  importPaymentFile,
} from "./payment-import.controller.js";

const router = Router();

// Administrative data-load action, same role gate as billing imports (rule 9).
router.use(protect, requireRole(UserRole.ADMIN));

/**
 * Idempotency (rule 17): PaymentImport.filename is UNIQUE. Re-uploading the
 * same payment file is rejected with 409; the parser also validates the
 * filename format before any database write.
 */
router.post("/", acceptPaymentFile, importPaymentFile);

export const PaymentImportRoutes = router;
