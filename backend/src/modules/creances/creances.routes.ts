import { Router } from "express";
import { UserRole } from "../../entities/User.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import {
  validate,
  validateParams,
  validateQuery,
} from "../../middlewares/validate.middleware.js";
import * as CreancesController from "./creances.controller.js";
import { interactionsRoutes } from "../interactions/interactions.routes.js";
import {
  AssignCreanceSchema,
  BulkAssignCreanceSchema,
  CreanceIdParamsSchema,
  ExportCreancesQuerySchema,
  ListCreancesQuerySchema,
  SetRelanceStepSchema,
  UpdateCreanceSchema,
} from "./creances.types.js";
import { ListPaymentsQuerySchema } from "../payments/payments.types.js";

import { filesRoutes } from "../files/files.routes.js";

const router = Router();

// Authentication required for all creances endpoints
router.use(protect);

// GET /api/creances — protect only, no role gate (scoping happens inside service)
router.get(
  "/",
  validateQuery(ListCreancesQuerySchema),
  CreancesController.list,
);

// GET /api/creances/export — must come before /:id so "export" is not treated as an id
router.get(
  "/export",
  validateQuery(ExportCreancesQuerySchema),
  CreancesController.exportCreances,
);

// PATCH /api/creances/assign — ADMIN only
// Bulk assignment endpoint. Must come before /:id/assign so "assign" is not
// treated as a créance id.
router.patch(
  "/assign",
  requireRole(UserRole.ADMIN),
  validate(BulkAssignCreanceSchema),
  CreancesController.bulkAssign,
);

// PATCH /api/creances/:id/assign — ADMIN only
router.patch(
  "/:id/assign",
  requireRole(UserRole.ADMIN),
  validateParams(CreanceIdParamsSchema),
  validate(AssignCreanceSchema),
  CreancesController.assign,
);

// PATCH /api/creances/:id/relance-step — manual relance override
// Open to ADMIN and the assigned USER. Out-of-scope or non-assigned
// créances return 404 via canAccessCreance.
router.patch(
  "/:id/relance-step",
  requireRole(UserRole.ADMIN, UserRole.USER),
  validateParams(CreanceIdParamsSchema),
  validate(SetRelanceStepSchema),
  CreancesController.setRelanceStep,
);

// GET /api/creances/assignment-summary
// Discover who has assigned work before drilling in via assignedUserId filters.
// Open to any authenticated user; no role gate, no scoping.
router.get(
  "/assignment-summary",
  CreancesController.assignmentSummary,
);

// GET /api/creances/:id/payments
router.get(
  "/:id/payments",
  validateParams(CreanceIdParamsSchema),
  validateQuery(ListPaymentsQuerySchema),
  CreancesController.payments,
);

// GET /api/creances/:id
router.get(
  "/:id",
  validateParams(CreanceIdParamsSchema),
  CreancesController.getById,
);

// PATCH /api/creances/:id — edit status/blacklist reason
// Open to ADMIN and the assigned USER. Out-of-scope or non-assigned
// créances return 404 via canAccessCreance.
router.patch(
  "/:id",
  requireRole(UserRole.ADMIN, UserRole.USER),
  validateParams(CreanceIdParamsSchema),
  validate(UpdateCreanceSchema),
  CreancesController.update,
);

// Nested sub-router for documents under a créance
// Resulting paths: POST /api/creances/:creanceId/documents, GET /api/creances/:creanceId/documents/:fileId
router.use("/:creanceId/documents", filesRoutes);

// Nested sub-router for interactions under a créance
// Resulting paths: GET /api/creances/:creanceId/interactions, POST /api/creances/:creanceId/interactions
router.use("/:creanceId/interactions", interactionsRoutes);

export const creancesRoutes = router;
