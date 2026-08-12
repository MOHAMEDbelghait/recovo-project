import { Router } from "express";
import { validate } from "../../middlewares/validate.middleware.js";
import { protect } from "../../middlewares/auth.middleware.js";
import { LoginSchema } from "./auth.types.js";
import * as AuthController from "./auth.controller.js";

export const authRoutes = Router();

authRoutes.post("/login", validate(LoginSchema), AuthController.login);
authRoutes.post("/logout", AuthController.logout);
authRoutes.get("/me", protect, AuthController.me);