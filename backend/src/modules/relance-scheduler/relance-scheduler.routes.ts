import { Router } from "express";
import { UserRole } from "../../entities/User.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import * as RelanceSchedulerController from "./relance-scheduler.controller.js";

const router = Router();

// Operational/administrative action, not a collector-facing endpoint (rule 9).
// Manual trigger for testing without waiting for the cron schedule to fire.
router.use(protect, requireRole(UserRole.ADMIN, UserRole.SUPER_USER));

/**
 * Idempotency (rule 17): runRelanceCheck only writes on genuine forward
 * movement of relanceStepIndex — calling it twice in a row with no time
 * passing is a no-op the second time (no re-advance, no double audit
 * entry). Safe to retry.
 */
router.post("/run", RelanceSchedulerController.run);

export const relanceSchedulerRoutes = router;
