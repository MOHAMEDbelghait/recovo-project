import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { UserRole } from "../entities/User.js";
import { requireRole } from "../middlewares/rbac.middleware.js";
import type { AuthRequest } from "../middlewares/auth.middleware.js";
import type { Response, NextFunction } from "express";
import { AppError } from "../utils/AppError.js";

describe("Integration & End-to-End Scoping Verification Tests", () => {
  const userA = {
    userId: "10000000-0000-0000-0000-000000000001",
    username: "user_a",
    role: UserRole.USER,
  };

  const superUser = {
    userId: "90000000-0000-0000-0000-000000000001",
    username: "superuser_admin",
    role: UserRole.SUPER_USER,
  };

  const adminUser = {
    userId: "90000000-0000-0000-0000-000000000002",
    username: "system_admin",
    role: UserRole.ADMIN,
  };

  test("RBAC requireRole middleware returns 403 when USER attempts reassignment", () => {
    const middleware = requireRole(UserRole.ADMIN, UserRole.SUPER_USER);

    const mockReq = { user: userA } as AuthRequest;
    const mockRes = {} as Response;

    let caughtError: AppError | undefined;
    const next: NextFunction = (err?: unknown) => {
      if (err instanceof AppError) {
        caughtError = err;
      }
    };

    middleware(mockReq, mockRes, next);

    assert.notEqual(caughtError, undefined);
    assert.equal(caughtError?.statusCode, 403);
    assert.equal(
      caughtError?.message,
      "You do not have permission to perform this action",
    );
  });

  test("RBAC requireRole middleware allows ADMIN and SUPER_USER for reassignment", () => {
    const middleware = requireRole(UserRole.ADMIN, UserRole.SUPER_USER);
    let nextCalled = false;
    const next: NextFunction = (err?: unknown) => {
      if (!err) nextCalled = true;
    };

    middleware({ user: superUser } as AuthRequest, {} as Response, next);
    assert.equal(nextCalled, true);

    nextCalled = false;
    middleware({ user: adminUser } as AuthRequest, {} as Response, next);
    assert.equal(nextCalled, true);
  });
});
