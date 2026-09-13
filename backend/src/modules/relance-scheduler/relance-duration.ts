import { RecoveryDurationUnit } from "../../constants/recoveryProcess.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Single source of truth for recovery-step duration arithmetic.
 *
 * Given a start instant and a (value, unit) pair, returns the earliest instant
 * at which the step becomes eligible for the next action/advance.
 *
 * Currently supports DAY. Additional units (HOUR, WEEK, etc.) can be added
 * here once the backend schema and validation accept them.
 */
export const addDuration = (start: Date, value: number, unit: RecoveryDurationUnit): Date => {
  switch (unit) {
    case RecoveryDurationUnit.DAY:
      return new Date(start.getTime() + value * MS_PER_DAY);
    default:
      throw new Error(`Unsupported recovery duration unit: ${unit}`);
  }
};

/**
 * Returns true when the configured duration has fully elapsed since the start
 * instant, inclusive of the boundary. The reference instant defaults to now.
 */
export const hasDurationElapsed = (
  start: Date,
  value: number,
  unit: RecoveryDurationUnit,
  now: Date = new Date(),
): boolean => addDuration(start, value, unit).getTime() <= now.getTime();

/**
 * Whole days elapsed between two instants, floored. Mirrors the previous
 * `daysSince` behavior for read-side consumers that still need it.
 */
export const daysSince = (start: Date, now: Date): number =>
  Math.floor((now.getTime() - start.getTime()) / MS_PER_DAY);
