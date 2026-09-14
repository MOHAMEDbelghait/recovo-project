import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { validate, validateParams } from "../../middlewares/validate.middleware.js";
import { UserRole } from "../../entities/User.js";
import * as RecoveryProcessesController from "./recovery-processes.controller.js";
import {
  RecoveryProcessIdParamsSchema,
  RecoveryProcessInputSchema,
  RecoveryProcessUpdateInputSchema,
  RecoveryProcessVersionIdParamsSchema,
  RecoveryProcessVersionCreateInputSchema,
  RecoveryProcessVersionCreateParamsSchema,
  RecoveryProcessVersionConditionUpdateInputSchema,
  RecoveryProcessVersionStepsUpdateInputSchema,
} from "./recovery-processes.types.js";

const router = Router();

// Recovery process configuration is an administrative concern.
router.use(protect, requireRole(UserRole.ADMIN));

router.get("/", RecoveryProcessesController.list);
router.post("/", validate(RecoveryProcessInputSchema), RecoveryProcessesController.create);
router.post(
  "/:processId/versions",
  validateParams(RecoveryProcessVersionCreateParamsSchema),
  validate(RecoveryProcessVersionCreateInputSchema),
  RecoveryProcessesController.createVersion,
);
router.get("/:id", validateParams(RecoveryProcessIdParamsSchema), RecoveryProcessesController.getById);
router.patch("/:id", validateParams(RecoveryProcessIdParamsSchema), validate(RecoveryProcessUpdateInputSchema), RecoveryProcessesController.update);
router.patch(
  "/versions/:versionId/conditions",
  validateParams(RecoveryProcessVersionIdParamsSchema),
  validate(RecoveryProcessVersionConditionUpdateInputSchema),
  RecoveryProcessesController.updateVersionConditions,
);
router.patch(
  "/versions/:versionId/steps",
  validateParams(RecoveryProcessVersionIdParamsSchema),
  validate(RecoveryProcessVersionStepsUpdateInputSchema),
  RecoveryProcessesController.updateVersionSteps,
);

export const recoveryProcessesRoutes = router;
