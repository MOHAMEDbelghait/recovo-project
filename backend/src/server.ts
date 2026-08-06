import "reflect-metadata";
import app from "./app.js";
import { env } from "./config/env.js";
import { AppDataSource } from "./config/data-source.js";
import { logger } from "./utils/logger.js";

const start = async () => {
  await AppDataSource.initialize();
  logger.info("Database connection established");

  app.listen(env.PORT, () => {
    logger.info(`Server running at http://localhost:${env.PORT}`);
    logger.info(`Documentation at http://localhost:${env.PORT}/api/docs`);
  });
};

start().catch((error) => {
  logger.error("Failed to start server", { error });
  process.exit(1);
});
