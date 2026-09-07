import { afterEach, describe, expect, test } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import type { Server } from "node:http";
import { UserRole } from "../entities/User.js";
import { errorHandler } from "../middlewares/error.middleware.js";
import { requestId } from "../middlewares/requestId.middleware.js";
import {
  createApiRateLimiter,
  createAuthRateLimiter,
} from "../middlewares/rateLimit.middleware.js";
import { signToken } from "../utils/jwt.js";

const servers: Server[] = [];

const start = async (configure: (app: express.Express) => void) => {
  const app = express();
  app.set("trust proxy", 0);
  app.use(requestId);
  app.use(express.json());
  app.use(cookieParser());
  configure(app);
  app.use(errorHandler);

  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test address");
  return `http://127.0.0.1:${address.port}`;
};

const closeServer = (server: Server) =>
  new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );

afterEach(async () => {
  await Promise.all(servers.splice(0).map(closeServer));
});

describe("API rate limiting", () => {
  test("allows requests within the general API limit and rejects the next request", async () => {
    const baseUrl = await start((app) => {
      app.use("/api", createApiRateLimiter({ windowMs: 60_000, limit: 2 }));
      app.get("/api/health", (_req, res) => res.json({ success: true }));
    });

    const first = await fetch(`${baseUrl}/api/health`);
    const second = await fetch(`${baseUrl}/api/health`);
    const exceeded = await fetch(`${baseUrl}/api/health`);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.headers.get("ratelimit")).toBeTruthy();
    expect(exceeded.status).toBe(429);
    expect(await exceeded.json()).toMatchObject({
      status: "error",
      message: "Too many requests. Please try again later.",
      requestId: expect.any(String),
    });
  });

  test("applies the stricter limiter to login without reducing the general limit", async () => {
    const baseUrl = await start((app) => {
      app.use(
        "/api/auth/login",
        createAuthRateLimiter({ windowMs: 60_000, limit: 1 }),
      );
      app.use("/api", createApiRateLimiter({ windowMs: 60_000, limit: 5 }));
      app.post("/api/auth/login", (_req, res) => res.json({ success: true }));
      app.get("/api/data", (_req, res) => res.json({ success: true }));
    });
    const loginRequest = () =>
      fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "admin", password: "secret" }),
      });

    expect((await loginRequest()).status).toBe(200);
    expect((await loginRequest()).status).toBe(429);
    expect((await fetch(`${baseUrl}/api/data`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/data`)).status).toBe(200);
  });

  test("keys valid authenticated traffic by user instead of a shared client IP", async () => {
    const baseUrl = await start((app) => {
      app.use("/api", createApiRateLimiter({ windowMs: 60_000, limit: 1 }));
      app.get("/api/data", (_req, res) => res.json({ success: true }));
    });
    const tokenA = signToken({
      userId: "10000000-0000-0000-0000-000000000001",
      username: "user_a",
      role: UserRole.USER,
    });
    const tokenB = signToken({
      userId: "10000000-0000-0000-0000-000000000002",
      username: "user_b",
      role: UserRole.USER,
    });
    const requestAs = (token: string) =>
      fetch(`${baseUrl}/api/data`, {
        headers: { authorization: `Bearer ${token}` },
      });

    expect((await requestAs(tokenA)).status).toBe(200);
    expect((await requestAs(tokenB)).status).toBe(200);
    expect((await requestAs(tokenA)).status).toBe(429);
  });

  test("separates login attempts for different usernames behind one network address", async () => {
    const baseUrl = await start((app) => {
      app.use(
        "/api/auth/login",
        createAuthRateLimiter({ windowMs: 60_000, limit: 1 }),
      );
      app.post("/api/auth/login", (_req, res) => res.json({ success: true }));
    });
    const loginAs = (username: string) =>
      fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password: "secret" }),
      });

    expect((await loginAs("user_a")).status).toBe(200);
    expect((await loginAs("user_b")).status).toBe(200);
    expect((await loginAs("USER_A")).status).toBe(429);
  });
});
