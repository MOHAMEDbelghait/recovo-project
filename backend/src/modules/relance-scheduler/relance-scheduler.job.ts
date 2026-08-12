import cron, { type ScheduledTask } from "node-cron";
import { logger } from "../../utils/logger.js";
import { RelanceSchedulerService } from "./relance-scheduler.service.js";

// Daily at 00:05 — gives the day boundary a small buffer before aging
// computations flip. node-cron 5-field standard format
// (min hour day month day-of-week).
const RELANCE_CRON_EXPRESSION = "5 0 * * *";

// Project-level constant — the deployment runs in Algeria, so aging
// thresholds are evaluated on Algerian local time. Hardcoded rather than
// read from process.env to keep env validation centralized (rule 30).
const RELANCE_CRON_TIMEZONE = "Africa/Algiers";

let scheduledTask: ScheduledTask | null = null;

/**
 * Registers the daily relance-scheduler cron job. Idempotent — calling it
 * more than once is a no-op so re-imports during hot reload don't stack
 * duplicate schedules.
 */
export const startRelanceSchedulerJob = (): void => {
  if (scheduledTask) {
    return;
  }

  scheduledTask = cron.schedule(
    RELANCE_CRON_EXPRESSION,
    async () => {
      logger.info("Relance scheduler: daily run starting");
      try {
        const summary = await RelanceSchedulerService.runRelanceCheck();
        logger.info("Relance scheduler: daily run finished", { ...summary });
      } catch (err) {
        // Caught here (not in the service, which already isolates per-row
        // failures) only if something above the per-row loop blows up —
        // e.g. the initial find() query. Log and let the next day's tick
        // retry; a cron job has no client to surface an error to.
        logger.error("Relance scheduler: daily run failed", {
          err: err instanceof Error ? err.message : String(err),
        });
      }
    },
    { timezone: RELANCE_CRON_TIMEZONE },
  );

  logger.info(`Relance scheduler job registered (${RELANCE_CRON_EXPRESSION})`);
};

/** Stops the scheduled job if one is registered — used by tests/teardown. */
export const stopRelanceSchedulerJob = (): void => {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
};
