import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import {
  validate,
  validateQuery,
} from "../../middlewares/validate.middleware.js";
import {
  CreateUserSchema,
  ListUsersQuerySchema,
  UpdateUserPreferencesSchema,
  UpdateUserSchema,
} from "./users.types.js";
import * as UsersController from "./users.controller.js";
import { UserRole } from "../../entities/User.js";

export const usersRoutes = Router();

// Self-service preference endpoints — any authenticated user can manage their own.
usersRoutes.get("/me/preferences", protect, UsersController.getPreferences);
usersRoutes.patch(
  "/me/preferences",
  protect,
  validate(UpdateUserPreferencesSchema),
  UsersController.setPreferences,
);

usersRoutes.use(protect, requireRole(UserRole.ADMIN, UserRole.SUPER_USER));

usersRoutes.get("/", validateQuery(ListUsersQuerySchema), UsersController.list);
usersRoutes.post("/", validate(CreateUserSchema), UsersController.create);
usersRoutes.patch("/:id", validate(UpdateUserSchema), UsersController.update);
usersRoutes.delete("/:id", UsersController.deactivate);
