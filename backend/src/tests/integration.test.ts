import { vi } from "vitest";
import { UserRole } from "../entities/User.js";
import { requireRole } from "../middlewares/rbac.middleware.js";
import { validate, validateParams } from "../middlewares/validate.middleware.js";
import type { AuthRequest } from "../middlewares/auth.middleware.js";
import type { Request, Response, NextFunction } from "express";
import { UpdateCreanceSchema } from "../modules/creances/creances.types.js";
import { UpdateUserSchema, UserIdParamsSchema } from "../modules/users/users.types.js";
import { AppError } from "../utils/AppError.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

describe("Integration & End-to-End Scoping Verification Tests", () => {
  const userA = {
    userId: "10000000-0000-0000-0000-000000000001",
    username: "user_a",
    role: UserRole.USER,
  };

  const adminUser = {
    userId: "90000000-0000-0000-0000-000000000001",
    username: "admin_user",
    role: UserRole.ADMIN,
  };

  test("RBAC requireRole middleware returns 403 when USER attempts admin action", () => {
    const middleware = requireRole(UserRole.ADMIN);

    const mockReq = { user: userA } as AuthRequest;
    const mockRes = {} as Response;

    let caughtError: AppError | undefined;
    const next: NextFunction = (err?: unknown) => {
      if (err instanceof AppError) {
        caughtError = err;
      }
    };

    middleware(mockReq, mockRes, next);

    expect(caughtError).toBeDefined();
    expect(caughtError?.statusCode).toBe(403);
    expect(caughtError?.message).toBe("You do not have permission to perform this action");
  });

  test("RBAC requireRole middleware allows ADMIN for admin action", () => {
    const middleware = requireRole(UserRole.ADMIN);
    let nextCalled = false;
    const next: NextFunction = (err?: unknown) => {
      if (!err) nextCalled = true;
    };

    middleware({ user: adminUser } as AuthRequest, {} as Response, next);
    expect(nextCalled).toBe(true);
  });

  test.each(["PATCH", "DELETE"])("%s /users/:id rejects an invalid UUID", () => {
    const middleware = validateParams(UserIdParamsSchema);
    let caughtError: AppError | undefined;
    const next: NextFunction = (err?: unknown) => {
      if (err instanceof AppError) caughtError = err;
    };

    middleware({ params: { id: "not-a-uuid" } } as unknown as Request, {} as Response, next);

    expect(caughtError?.statusCode).toBe(400);
    expect(caughtError?.message).toContain("User id must be a valid UUID");
  });

  test.each([
    ["user", UpdateUserSchema],
    ["créance", UpdateCreanceSchema],
  ])("PATCH %s rejects an empty payload", (_resource, schema) => {
    const middleware = validate(schema);
    let caughtError: AppError | undefined;
    const next: NextFunction = (err?: unknown) => {
      if (err instanceof AppError) caughtError = err;
    };

    middleware({ body: {} } as Request, {} as Response, next);

    expect(caughtError?.statusCode).toBe(400);
    expect(caughtError?.message).toContain("At least one field must be provided");
  });
});
