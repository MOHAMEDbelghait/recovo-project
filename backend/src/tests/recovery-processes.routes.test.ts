import { describe, test, expect } from "vitest";
import { recoveryProcessesRoutes } from "../modules/recovery-processes/recovery-processes.routes.js";

describe("recovery-processes routes", () => {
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
        { path: "/:id", methods: ["get"] },
        { path: "/:id", methods: ["patch"] },
        { path: "/versions/:versionId/conditions", methods: ["patch"] },
        { path: "/versions/:versionId/steps", methods: ["patch"] },
      ]),
    );
  });
});
