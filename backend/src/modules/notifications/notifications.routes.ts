import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import * as NotificationsController from "./notifications.controller.js";
import {
  NotificationExportQuerySchema,
  ListNotificationsQuerySchema,
  NotificationIdParamsSchema,
} from "./notifications.types.js";

const router = Router();

// Notification list/read state is personal. Digest export additionally allows
// ADMIN to export another user's notification after service-level validation.
router.use(protect);

router.get("/", validateQuery(ListNotificationsQuerySchema), NotificationsController.list);
router.get("/unread-count", NotificationsController.unreadCount);
router.get(
  "/:id/export",
  validateParams(NotificationIdParamsSchema),
  validateQuery(NotificationExportQuerySchema),
  NotificationsController.exportNotification,
);
router.patch("/read-all", NotificationsController.markAllAsRead);
router.patch(
  "/:id/read",
  validateParams(NotificationIdParamsSchema),
  NotificationsController.markAsRead,
);

export const notificationsRoutes = router;
