import { Router } from "express";
import { UserRole } from "../../entities/User.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { validate, validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import * as CreancesController from "./creances.controller.js";
import { AssignCreanceSchema, CreanceIdParamsSchema, ListCreancesQuerySchema } from "./creances.types.js";

import { filesRoutes } from "../files/files.routes.js";

const router = Router();

// Authentication required for all creances endpoints
router.use(protect);

// GET /api/creances — protect only, no role gate (scoping happens inside service)
router.get("/", validateQuery(ListCreancesQuerySchema), CreancesController.list);

// PATCH /api/creances/:id/assign — protect + requireRole(UserRole.ADMIN, UserRole.SUPER_USER)
router.patch(
  "/:id/assign",
  requireRole(UserRole.ADMIN, UserRole.SUPER_USER),
  validateParams(CreanceIdParamsSchema),
  validate(AssignCreanceSchema),
  CreancesController.assign,
);

// Nested sub-router for documents under a créance
// Resulting paths: POST /api/creances/:creanceId/documents, GET /api/creances/:creanceId/documents/:fileId
router.use("/:creanceId/documents", filesRoutes);

export const creancesRoutes = router;
export const CreancesRoutes = router;
