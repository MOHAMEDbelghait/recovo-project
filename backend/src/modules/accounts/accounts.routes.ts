import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validateParams } from "../../middlewares/validate.middleware.js";
import * as AccountsController from "./accounts.controller.js";
import { AccountIdParamsSchema } from "./accounts.types.js";

const router = Router();

// No role or assignment gate: any authenticated user may fetch any existing
// account by id, matching client and créance detail visibility (rules 7/9).
router.use(protect);

router.get("/:id", validateParams(AccountIdParamsSchema), AccountsController.getById);

export const accountsRoutes = router;
