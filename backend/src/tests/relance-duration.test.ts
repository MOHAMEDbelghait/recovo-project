import { RecoveryDurationUnit } from "../constants/recoveryProcess.js";
import { addDuration, hasDurationElapsed, daysSince } from "../modules/relance-scheduler/relance-duration.js";

describe("relance-duration", () => {
  test("addDuration adds the configured number of days", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const result = addDuration(start, 3, RecoveryDurationUnit.DAY);
    expect(result.getTime()).toBe(new Date("2026-01-04T00:00:00Z").getTime());
  });

  test("hasDurationElapsed returns false immediately at the boundary", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-01-03T23:59:59Z");
    expect(hasDurationElapsed(start, 3, RecoveryDurationUnit.DAY, now)).toBe(false);
  });

  test("hasDurationElapsed returns true after the duration", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-01-04T00:00:00Z");
    expect(hasDurationElapsed(start, 3, RecoveryDurationUnit.DAY, now)).toBe(true);
  });

  test("daysSince floors to whole days", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-01-02T23:59:59Z");
    expect(daysSince(start, now)).toBe(1);
  });
});
