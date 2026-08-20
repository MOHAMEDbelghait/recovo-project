import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Replaces the universal relanceStage/RELANCE_STAGES model with the real
 * 4-track process (see constants/relance.ts): Creance.relanceStage
 * (0-3, tied to the old universal stages) is repurposed into
 * Creance.relanceStepIndex (position within whichever track currently
 * applies — not comparable across a track change).
 *
 * Also adds Account.phone (nullable — drives Track C vs Track D selection)
 * and Client.email (nullable, not yet read by any business logic).
 *
 * DATA MIGRATION: for créances whose old relanceStage was nonzero, that value
 * is carried over as the starting relanceStepIndex rather than zeroing
 * everyone back to 0. It will NOT correspond to a meaningful position in
 * whichever new track applies (tracks differ in step count/meaning) — this
 * is a deliberate "preserve some signal that progress had been made" choice,
 * not a claim of positional equivalence. The next prompt's scheduler must
 * not assume relanceStepIndex reflects a real step in the current track for
 * créances migrated this way.
 *
 * Generated via `migration:generate` then restructured by hand to insert the
 * data-carry-over step between the nullable-add and the NOT NULL/drop steps
 * (the raw generator dropped relanceStage before any value could be copied).
 */
export class AddRelanceTracksAccountClientFields1786959969396 implements MigrationInterface {
    name = 'AddRelanceTracksAccountClientFields1786959969396'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- 1. New Account/Client columns — plain nullable adds, no data step ---
        await queryRunner.query(`ALTER TABLE "accounts" ADD "phone" varchar2(32)`);
        await queryRunner.query(`ALTER TABLE "clients" ADD "email" varchar2(255)`);

        // --- 2. Add the new creances columns nullable first so the old ---
        // ---    relanceStage value can be copied over before NOT NULL. ---
        await queryRunner.query(`ALTER TABLE "creances" ADD "relanceStepIndex" number`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "relanceStepUpdatedAt" timestamp`);

        // --- 3. DATA MIGRATION: carry over old relanceStage as the starting ---
        // ---    relanceStepIndex (see class comment for the tradeoff).     ---
        await queryRunner.query(`UPDATE "creances" SET "relanceStepIndex" = "relanceStage"`);
        await queryRunner.query(`UPDATE "creances" SET "relanceStepUpdatedAt" = "relanceStageUpdatedAt"`);

        // --- 4. Make relanceStepIndex NOT NULL with the same default as before ---
        await queryRunner.query(`ALTER TABLE "creances" MODIFY "relanceStepIndex" DEFAULT 0 NOT NULL`);

        // --- 5. Drop the old columns now that their data has been carried over ---
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "relanceStage"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "relanceStageUpdatedAt"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // --- 1. Re-add the old creances columns as nullable ---
        await queryRunner.query(`ALTER TABLE "creances" ADD "relanceStage" number`);
        await queryRunner.query(`ALTER TABLE "creances" ADD "relanceStageUpdatedAt" timestamp`);

        // --- 2. Best-effort backfill — same caveat as the up migration: this ---
        // ---    is not a claim that the values are positionally meaningful. ---
        await queryRunner.query(`UPDATE "creances" SET "relanceStage" = "relanceStepIndex"`);
        await queryRunner.query(`UPDATE "creances" SET "relanceStageUpdatedAt" = "relanceStepUpdatedAt"`);

        // --- 3. Restore NOT NULL + default on relanceStage ---
        await queryRunner.query(`ALTER TABLE "creances" MODIFY "relanceStage" DEFAULT 0 NOT NULL`);

        // --- 4. Drop the new creances columns ---
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "relanceStepUpdatedAt"`);
        await queryRunner.query(`ALTER TABLE "creances" DROP COLUMN "relanceStepIndex"`);

        // --- 5. Drop the new Account/Client columns ---
        await queryRunner.query(`ALTER TABLE "clients" DROP COLUMN "email"`);
        await queryRunner.query(`ALTER TABLE "accounts" DROP COLUMN "phone"`);
    }

}
