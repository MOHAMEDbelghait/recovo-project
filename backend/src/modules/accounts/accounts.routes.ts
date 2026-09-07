import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validate, validateParams } from "../../middlewares/validate.middleware.js";
import * as AccountsController from "./accounts.controller.js";
import {
  AccountIdParamsSchema,
  UpdateAccountStatusSchema,
} from "./accounts.types.js";
import { paymentsRoutes } from "../payments/payments.routes.js";

const router = Router();

// No role or assignment gate: any authenticated user may fetch any existing
// account by id, matching client and créance detail visibility (rules 7/9).
router.use(protect);

router.get("/:id", validateParams(AccountIdParamsSchema), AccountsController.getById);
router.patch(
  "/:id/status",
  validateParams(AccountIdParamsSchema),
  validate(UpdateAccountStatusSchema),
  AccountsController.updateStatus,
);

// Nested sub-router for payments under an account.
// Resulting path: GET /api/accounts/:id/payments
router.use("/:id/payments", paymentsRoutes);

export const accountsRoutes = router;
