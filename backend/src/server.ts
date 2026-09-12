import "reflect-metadata";
import app from "./app.js";
import { env } from "./config/env.js";
import { AppDataSource } from "./config/data-source.js";
import { logger } from "./utils/logger.js";
import { startRelanceSchedulerJob } from "./modules/relance-scheduler/relance-scheduler.job.js";

const start = async () => {
  await AppDataSource.initialize();
  logger.info("Database connection established");

  // First scheduled job in the project — register cron jobs here as more
  // are added. Started after the DataSource is ready so the first tick
  // can't fire before the DB is reachable.
  startRelanceSchedulerJob();

  app.listen(env.PORT, () => {
    logger.info(`Server running at http://localhost:${env.PORT}`);
    logger.info(`Documentation at http://localhost:${env.PORT}/api/docs`);
  });
};

start().catch((error) => {
  logger.error("Failed to start server", { error });
  // The caught value may be a non-Error object or have non-enumerable fields;
  // log it explicitly to the console before exiting so the root cause is visible.
  console.error("Failed to start server");
  console.error(error);
  if (error instanceof Error) {
    console.error(error.stack);
  }
  process.exit(1);
});
