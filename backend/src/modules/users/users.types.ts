import { z } from "zod";
import { UserRole } from "../../entities/User.js";
import { pageSizeSchema } from "../../utils/pagination.js";

export const USER_SORT_FIELDS = ["username", "createdAt"] as const;
export type UserSortField = (typeof USER_SORT_FIELDS)[number];

export const CreateUserSchema = z.object({
  username: z.string().min(1, "Username is required"),
  role: z.nativeEnum(UserRole).default(UserRole.USER),
});

export const UpdateUserSchema = z
  .object({
    role: z.nativeEnum(UserRole).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const UserIdParamsSchema = z.object({
  id: z.string().uuid("User id must be a valid UUID"),
});

export const ListUsersQuerySchema = pageSizeSchema.extend({
  sortBy: z.enum(USER_SORT_FIELDS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
});

export type CreateUserDto = z.infer<typeof CreateUserSchema>;
export type UpdateUserDto = z.infer<typeof UpdateUserSchema>;
export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>;