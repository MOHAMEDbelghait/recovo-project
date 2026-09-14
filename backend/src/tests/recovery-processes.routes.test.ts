import { describe, test, expect, vi } from "vitest";
import type { Response } from "express";
import { recoveryProcessesRoutes } from "../modules/recovery-processes/recovery-processes.routes.js";
import { protect, type AuthRequest } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/rbac.middleware.js";
import { UserRole } from "../entities/User.js";

describe("recovery-processes routes", () => {
  test("rejects an unauthenticated create request", async () => {
    const req = { get: vi.fn(), cookies: {} } as unknown as AuthRequest;
    await expect(protect(req, {} as Response, vi.fn())).rejects.toMatchObject({ statusCode: 401 });
  });

  test("rejects a non-admin create request", () => {
    const middleware = requireRole(UserRole.ADMIN);
    const req = {
      user: { userId: "user-1", username: "user", role: UserRole.USER },
    } as AuthRequest;
    let error: unknown;
    middleware(req, {} as Response, (value) => { error = value; });
    expect(error).toMatchObject({ statusCode: 403 });
  });

  test("does not register any DELETE routes", () => {
    const routes = recoveryProcessesRoutes.stack
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route.path,
        methods: Object.keys(layer.route.methods),
      }));

    expect(routes.some((r) => r.methods.includes("delete"))).toBe(false);
    expect(routes).toEqual(
      expect.arrayContaining([
        { path: "/", methods: ["get"] },
        { path: "/", methods: ["post"] },
        { path: "/:processId/versions", methods: ["post"] },
        { path: "/:id", methods: ["get"] },
        { path: "/:id", methods: ["patch"] },
        { path: "/versions/:versionId/conditions", methods: ["patch"] },
        { path: "/versions/:versionId/steps", methods: ["patch"] },
      ]),
    );
  });
});
