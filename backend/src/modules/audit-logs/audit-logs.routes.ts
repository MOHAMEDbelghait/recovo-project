import { Router } from "express";
import { UserRole } from "../../entities/User.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import * as AuditLogsController from "./audit-logs.controller.js";
import {
  AuditLogIdParamsSchema,
  ListAuditLogsQuerySchema,
} from "./audit-logs.types.js";

const router = Router();

// Audit logs are ADMIN only.
router.use(protect, requireRole(UserRole.ADMIN));

router.get(
  "/",
  validateQuery(ListAuditLogsQuerySchema),
  AuditLogsController.list,
);

router.get(
  "/:id",
  validateParams(AuditLogIdParamsSchema),
  AuditLogsController.getById,
);

export const auditLogsRoutes = router;
