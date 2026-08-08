import { z } from "zod";
import { UserRole } from "../../entities/User.js";

export const CreateUserSchema = z.object({
  username: z.string().min(1, "Username is required"),
  role: z.nativeEnum(UserRole).default(UserRole.USER),
});

export const UpdateUserSchema = z.object({
  role: z.nativeEnum(UserRole).optional(),
  isActive: z.boolean().optional(),
});

export type CreateUserDto = z.infer<typeof CreateUserSchema>;
export type UpdateUserDto = z.infer<typeof UpdateUserSchema>;