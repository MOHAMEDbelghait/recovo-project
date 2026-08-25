import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import * as NotificationsController from "./notifications.controller.js";
import {
  DailyDigestExportQuerySchema,
  ListNotificationsQuerySchema,
  NotificationIdParamsSchema,
} from "./notifications.types.js";

const router = Router();

// Notifications are strictly personal: every endpoint filters to the
// authenticated caller's own rows. No role gate is needed because ADMIN
// and USER have the same boundary here (rules 7/9).
router.use(protect);

router.get("/", validateQuery(ListNotificationsQuerySchema), NotificationsController.list);
router.get("/unread-count", NotificationsController.unreadCount);
router.get(
  "/daily-digest/export",
  validateQuery(DailyDigestExportQuerySchema),
  NotificationsController.exportDailyDigest,
);
router.patch("/read-all", NotificationsController.markAllAsRead);
router.patch(
  "/:id/read",
  validateParams(NotificationIdParamsSchema),
  NotificationsController.markAsRead,
);

export const notificationsRoutes = router;
