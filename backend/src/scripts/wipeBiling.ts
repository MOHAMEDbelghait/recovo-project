import "dotenv/config";
import { AppDataSource } from "../config/data-source.js";
import { Creance } from "../entities/Creance.js";
import { Client } from "../entities/Client.js";
import { logger } from "../utils/logger.js";

const confirmed = process.argv.includes("--confirm");

if (!confirmed) {
  logger.error(
    "This deletes ALL Client and Creance rows. Re-run with --confirm to proceed: npx tsx src/scripts/wipeBiling.ts --confirm",
  );
  process.exit(1);
}

const run = async () => {
  try {
    await AppDataSource.initialize();

    const creanceRepo = AppDataSource.getRepository(Creance);
    const clientRepo = AppDataSource.getRepository(Client);

    const creanceCountBefore = await creanceRepo.count();
    const clientCountBefore = await clientRepo.count();

    // Perform wipe inside a transaction using QueryBuilder
    await AppDataSource.transaction(async (transactionalEntityManager) => {
      // 1. Delete child entity (Creance) first to avoid FK constraint issues
      await transactionalEntityManager
        .createQueryBuilder()
        .delete()
        .from(Creance)
        .execute();

      // 2. Delete parent entity (Client)
      await transactionalEntityManager
        .createQueryBuilder()
        .delete()
        .from(Client)
        .execute();
    });

    logger.info(
      `Successfully wiped ${creanceCountBefore} Creance row(s) and ${clientCountBefore} Client row(s).`,
    );
  } finally {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  }
};

run().catch((err) => {
  logger.error("Failed to wipe clients/creances:", err);
  process.exit(1);
});
