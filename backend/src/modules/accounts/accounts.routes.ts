import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validateParams } from "../../middlewares/validate.middleware.js";
import * as AccountsController from "./accounts.controller.js";
import { AccountIdParamsSchema } from "./accounts.types.js";

const router = Router();

// No role gate: visibility is assignment-scoped inside AccountsService — an
// account only surfaces when at least one of its créances is assigned to the
// caller (rules 7/9). Out-of-scope returns 404, not 403, matching the
// client-detail pattern used everywhere else in this project.
router.use(protect);

router.get("/:id", validateParams(AccountIdParamsSchema), AccountsController.getById);

export const accountsRoutes = router;
