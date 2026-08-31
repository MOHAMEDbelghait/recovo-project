import { AppDataSource } from "./src/config/data-source.js";
import { PaymentImport } from "./src/entities/PaymentImport.js";
import { Payment } from "./src/entities/Payment.js";

const FILENAME = "FI119_TRAITE_POS_20260830.csv";

async function main() {
  await AppDataSource.initialize();

  const importRepo = AppDataSource.getRepository(PaymentImport);
  const paymentRepo = AppDataSource.getRepository(Payment);

  const paymentImport = await importRepo.findOne({ where: { filename: FILENAME } });
  if (!paymentImport) {
    console.log(`No PaymentImport found for ${FILENAME}`);
    await AppDataSource.destroy();
    return;
  }

  const { id, filename } = paymentImport;
  const deleteResult = await paymentRepo.delete({ paymentImportId: id });
  await importRepo.remove(paymentImport);

  console.log(
    `Deleted PaymentImport ${filename} (${id}) and ${deleteResult.affected ?? 0} associated Payment rows.`,
  );

  await AppDataSource.destroy();
}

main().catch(async (error) => {
  console.error("Failed to delete payment import:", error);
  try {
    await AppDataSource.destroy();
  } catch {
    // ignore
  }
  process.exit(1);
});
