import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import cors from "cors";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import fs from "fs";
import path from "path";

import type { Request, Response, NextFunction } from "express";

import { env } from "./config/env.js";
import { errorHandler } from "./middlewares/error.middleware.js";
import { requestId } from "./middlewares/requestId.middleware.js";
import { apiRateLimiter, authRateLimiter } from "./middlewares/rateLimit.middleware.js";
import { logger } from "./utils/logger.js";
import { AppError } from "./utils/AppError.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { usersRoutes } from "./modules/users/users.routes.js";
import { BillingImportRoutes } from "./modules/billing-import/billing-import.routes.js";
import { PaymentImportRoutes } from "./modules/payment-import/payment-import.routes.js";
import { ClientsRoutes } from "./modules/clients/clients.routes.js";
import { accountsRoutes } from "./modules/accounts/accounts.routes.js";
import { creancesRoutes } from "./modules/creances/creances.routes.js";
import { notificationsRoutes } from "./modules/notifications/notifications.routes.js";
import { relanceSchedulerRoutes } from "./modules/relance-scheduler/relance-scheduler.routes.js";
import { relanceTracksRoutes } from "./modules/relance-tracks/relance-tracks.routes.js";
import { recoveryProcessesRoutes } from "./modules/recovery-processes/recovery-processes.routes.js";
import { auditLogsRoutes } from "./modules/audit-logs/audit-logs.routes.js";

const openApiPath = path.join(process.cwd(), "src/docs/openapi.yaml");
const openApiFile = fs.readFileSync(openApiPath, "utf8");
const openApiSpec = YAML.parse(openApiFile);

// Fail loudly at boot, not silently at runtime (rule 30). An empty/invalid
// spec here doesn't crash swagger-ui-express — it just falls back to a
// broken default client-side fetch, producing a confusing "Failed to load
// API definition" error that looks unrelated to this file.
if (!openApiSpec || Object.keys(openApiSpec).length === 0) {
  throw new Error(
    `openapi.yaml at ${openApiPath} is empty or failed to parse — /api/docs would silently break at runtime otherwise. Populate it before starting the server.`,
  );
}

const app = express();

app.set("trust proxy", env.TRUST_PROXY_HOPS);
app.use(requestId);
app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
    exposedHeaders: ["Content-Disposition"],
  }),
);
app.use(express.json());
app.use(cookieParser());
app.use("/api/auth/login", authRateLimiter);
app.use("/api", apiRateLimiter);
app.use(
  morgan("dev", {
    stream: { write: (message) => logger.info(message.trim()) },
  }),
);
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

app.use("/api/creances", creancesRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/billing-imports", BillingImportRoutes);
app.use("/api/payment-imports", PaymentImportRoutes);
app.use("/api/clients", ClientsRoutes);
app.use("/api/accounts", accountsRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api/relance-scheduler", relanceSchedulerRoutes);
app.use("/api/relance-tracks", relanceTracksRoutes);
app.use("/api/recovery-processes", recoveryProcessesRoutes);
app.use("/api/audit-logs", auditLogsRoutes);

app.use((req: Request, _res: Response, next: NextFunction) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});
app.use(errorHandler);

export default app;