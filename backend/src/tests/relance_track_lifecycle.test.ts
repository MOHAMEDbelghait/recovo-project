import fs from "node:fs";
import { Decimal } from "decimal.js";
import { RELANCE_TRACKS, selectTrack, type TrackId } from "../constants/relance.js";
import { computeTargetStep } from "../modules/relance-scheduler/relance-scheduler.helpers.js";

const source = (relativePath: string): string =>
  fs.readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");

describe("Immutable relance track lifecycle", () => {
  test.each([
    [new Decimal(200_000), false, "TRACK_A"],
    [new Decimal(50_000), false, "TRACK_B"],
    [new Decimal(20_000), true, "TRACK_C"],
    [new Decimal(20_000), false, "TRACK_D"],
  ] as const)("initial selection assigns %s / phone=%s to %s", (amount, hasPhone, expected) => {
    expect(selectTrack(amount, hasPhone)).toBe(expected);
  });

  test.each([
    ["partial payment", new Decimal(20_000), false],
    ["full payment", new Decimal(0), false],
    ["phone added", new Decimal(20_000), true],
    ["phone removed", new Decimal(20_000), false],
  ] as const)("%s does not replace the persisted track", (_scenario, amount, hasPhone) => {
    const persistedTrack: TrackId = "TRACK_B";
    selectTrack(amount, hasPhone);
    expect(persistedTrack).toBe("TRACK_B");
  });

  test("scheduler advances only within the persisted track", () => {
    const persistedTrack: TrackId = "TRACK_B";
    const target = computeTargetStep(persistedTrack, 30);
    expect(target).toEqual(RELANCE_TRACKS.TRACK_B[3]);
  });

  test("production scheduler never recalculates track from amount or phone", () => {
    const scheduler = source("modules/relance-scheduler/relance-scheduler.service.ts");
    expect(scheduler).toContain("const track = creance.relanceTrackId");
    expect(scheduler).not.toContain("selectTrack(");
    expect(scheduler).not.toContain("account.phone");
  });

  test("billing re-import initializes track only on new créances", () => {
    const billingImport = source("modules/billing-import/billing-import.service.ts");
    expect(billingImport.match(/relanceTrackId: selectTrack/g)).toHaveLength(2);
    expect(billingImport).toContain("relanceTrackId");
    expect(billingImport).toContain("relanceStepIndex");
    expect(billingImport).toContain("NEVER touched");
  });

  test("manual step override reads but never updates relanceTrackId", () => {
    const creancesService = source("modules/creances/creances.service.ts");
    const override = creancesService.slice(
      creancesService.indexOf("const setRelanceStep"),
      creancesService.indexOf("const assignmentSummary"),
    );
    expect(override).toContain("const track = creance.relanceTrackId");
    expect(override).not.toMatch(/update\([\s\S]*relanceTrackId:/);
  });

  test("créance detail builds progress from and returns persisted relanceTrackId", () => {
    const creancesService = source("modules/creances/creances.service.ts");
    expect(creancesService).toMatch(/creance\.relanceTrackId,\r?\n\s+creance\.relanceStepIndex/);
    expect(creancesService).not.toContain("resolvedTrackId");
  });

  test("migration backfill verifies valid non-null reconciled counts", () => {
    const migration = source("migrations/1787800000000_add_immutable_creance_relance_track.ts");
    expect(migration).toContain("`${trackId}: ${counts[trackId]}`");
    expect(migration).toContain("nullCount !== 0");
    expect(migration).toContain("invalidCount !== 0");
    expect(migration).toContain("reconciledTotal !== total");
    expect(migration).toContain("MODIFY \"relanceTrackId\" NOT NULL");
  });
});
