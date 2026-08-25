import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds COURIER and MISE_EN_DEMEURE to the interactions type CHECK constraint.
 */
export class AddInteractionTypesCourierMiseEnDemeure1787600000000 implements MigrationInterface {
    name = "AddInteractionTypesCourierMiseEnDemeure1787600000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "interactions" DROP CONSTRAINT "CHK_INTERACTION_TYPE"
        `);
        await queryRunner.query(`
            ALTER TABLE "interactions"
            ADD CONSTRAINT "CHK_INTERACTION_TYPE"
            CHECK ("type" IN ('SMS', 'CALL', 'EMAIL', 'VISIT', 'COURIER', 'MISE_EN_DEMEURE'))
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "interactions" DROP CONSTRAINT "CHK_INTERACTION_TYPE"
        `);
        await queryRunner.query(`
            ALTER TABLE "interactions"
            ADD CONSTRAINT "CHK_INTERACTION_TYPE"
            CHECK ("type" IN ('SMS', 'CALL', 'EMAIL', 'VISIT'))
        `);
    }
}
