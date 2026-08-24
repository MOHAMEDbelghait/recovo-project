import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validate, validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import * as InteractionsController from "./interactions.controller.js";
import {
  CreateInteractionSchema,
  CreanceParamsSchema,
  InteractionIdParamsSchema,
  ListInteractionsQuerySchema,
  UpdateInteractionSchema,
} from "./interactions.types.js";

const router = Router({ mergeParams: true });

// Authentication required for all interaction endpoints.
// No extra role gate: anyone who can access the parent créance can log an interaction.
router.use(protect);

// GET /api/creances/:creanceId/interactions
router.get(
  "/",
  validateParams(CreanceParamsSchema),
  validateQuery(ListInteractionsQuerySchema),
  InteractionsController.list,
);

// POST /api/creances/:creanceId/interactions
router.post(
  "/",
  validateParams(CreanceParamsSchema),
  validate(CreateInteractionSchema),
  InteractionsController.create,
);

// PATCH /api/creances/:creanceId/interactions/:id
// Edit an existing interaction. Permission: the interaction's creator or an
// elevated role. Editing never re-evaluates the parent créance's status.
router.patch(
  "/:id",
  validateParams(InteractionIdParamsSchema),
  validate(UpdateInteractionSchema),
  InteractionsController.update,
);

export const interactionsRoutes = router;
