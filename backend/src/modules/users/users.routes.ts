import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/rbac.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { CreateUserSchema, UpdateUserSchema } from "./users.types.js";
import * as UsersController from "./users.controller.js";
import { UserRole } from "../../entities/User.js";

export const usersRoutes = Router();

usersRoutes.use(protect, requireRole(UserRole.ADMIN));

usersRoutes.get("/", UsersController.list);
usersRoutes.post("/", validate(CreateUserSchema), UsersController.create);
usersRoutes.patch("/:id", validate(UpdateUserSchema), UsersController.update);
usersRoutes.delete("/:id", UsersController.deactivate);