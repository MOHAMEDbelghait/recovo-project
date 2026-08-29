import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import * as PaymentsController from "./payments.controller.js";
import {
  AccountPaymentsParamsSchema,
  ListAccountPaymentsQuerySchema,
} from "./payments.types.js";

const router = Router({ mergeParams: true });

// Authentication required. No role or assignment gate: any authenticated
// user may list any existing account's payments, matching account detail
// visibility (rules 7/9). Payments are immutable — no POST/PATCH/DELETE.
router.use(protect);

// GET /api/accounts/:id/payments — paginated, read-only payment history.
router.get(
  "/",
  validateParams(AccountPaymentsParamsSchema),
  validateQuery(ListAccountPaymentsQuerySchema),
  PaymentsController.listForAccount,
);

export const paymentsRoutes = router;
