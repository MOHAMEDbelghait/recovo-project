import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import {
  validate,
  validateParams,
  validateQuery,
} from "../../middlewares/validate.middleware.js";
import {
  CreateUserSchema,
  ListUsersQuerySchema,
  UpdateUserSchema,
  UserIdParamsSchema,
} from "./users.types.js";
import * as UsersController from "./users.controller.js";
import { UserRole } from "../../entities/User.js";

export const usersRoutes = Router();

usersRoutes.use(protect, requireRole(UserRole.ADMIN));

usersRoutes.get("/", validateQuery(ListUsersQuerySchema), UsersController.list);
usersRoutes.post("/", validate(CreateUserSchema), UsersController.create);
usersRoutes.patch(
  "/:id",
  validateParams(UserIdParamsSchema),
  validate(UpdateUserSchema),
  UsersController.update,
);
usersRoutes.delete(
  "/:id",
  validateParams(UserIdParamsSchema),
  UsersController.deactivate,
);
