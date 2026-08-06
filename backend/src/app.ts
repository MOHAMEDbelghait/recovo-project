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
import { logger } from "./utils/logger.js";
import { AppError } from "./utils/AppError.js";
import { FilesRoutes } from "./modules/files/files.routes.js";

const openApiPath = path.join(process.cwd(), "src/docs/openapi.yaml");
const openApiFile = fs.readFileSync(openApiPath, "utf8");
const openApiSpec = YAML.parse(openApiFile);

const app = express();

app.use(requestId);
app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());
app.use(
  morgan("dev", {
    stream: { write: (message) => logger.info(message.trim()) },
  }),
);
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

app.use("/api", FilesRoutes);

app.use((req: Request, _res: Response, next: NextFunction) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});
app.use(errorHandler);

export default app;
