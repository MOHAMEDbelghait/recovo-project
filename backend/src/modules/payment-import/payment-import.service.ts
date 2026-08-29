import type { EntityManager } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Account } from "../../entities/Account.js";
import { Payment } from "../../entities/Payment.js";
import { PaymentImport } from "../../entities/PaymentImport.js";
import type { PaymentImportStatus } from "../../entities/PaymentImport.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { CreancesService } from "../creances/creances.service.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { logger } from "../../utils/logger.js";
import { parsePaymentCsv } from "./payment-import.parser.js";
import type {
  ParsedPaymentFile,
  PaymentImportActor,
  PaymentImportSummary,
  UnmatchedPaymentRow,
} from "./payment-import.types.js";

/**
 * Counters for one payment import run. The definitions are (business rule 8):
 *
 *   recordsProcessed — total data rows encountered (valid + invalid)
 *   recordsImported  — valid rows matched to an Account and inserted as Payment
 *   recordsUnmatched — valid rows whose grand_compte has no Account match
 *   recordsFailed    — rows rejected because of parser validation errors
 *   recordsWithoutActiveCreance — valid rows inserted against an Account that
 *     had NO active Creance at import time. Informational only; rows here are
 *     already counted in recordsImported. The payment is still persisted.
 *
 * Valid unmatched rows are not counted as failed — they are valid source data
 * that simply has no current account in the system.
 */
type PaymentImportCounters = {
  recordsProcessed: number;
  recordsImported: number;
  recordsUnmatched: number;
  recordsFailed: number;
  recordsWithoutActiveCreance: number;
};

const buildSummary = (
  paymentImport: PaymentImport,
): PaymentImportSummary => ({
  importId: paymentImport.id,
  filename: paymentImport.filename,
  fileDate: paymentImport.fileDate,
  status: paymentImport.status,
  recordsProcessed: paymentImport.recordsProcessed,
  recordsImported: paymentImport.recordsImported,
  recordsUnmatched: paymentImport.recordsUnmatched,
  recordsFailed: paymentImport.recordsFailed,
  recordsWithoutActiveCreance: paymentImport.recordsWithoutActiveCreance,
});

const computeStatus = (counters: PaymentImportCounters): PaymentImportStatus => {
  if (counters.recordsImported === 0) return "FAILED";
  if (
    counters.recordsUnmatched === 0 &&
    counters.recordsFailed === 0 &&
    counters.recordsImported === counters.recordsProcessed
  ) {
    return "SUCCESS";
  }
  return "PARTIAL";
};

/**
 * Finds an Account by its custcode (grandCompte). Uses a targeted select
 * to avoid loading unnecessary relations (rule 11).
 */
const findAccountByCustcode = async (
  manager: EntityManager,
  custcode: string,
): Promise<{ id: string } | null> => {
  const repo = manager.getRepository(Account);
  const account = await repo.findOne({
    where: { custcode },
    select: { id: true, custcode: true },
  });
  return account ? { id: account.id } : null;
};

/**
 * Inserts one Payment row inside the import transaction. Payment records
 * are immutable — there is no update path.
 */
const insertPayment = async (
  manager: EntityManager,
  row: ParsedPaymentFile["rows"][number],
  accountId: string,
  paymentImportId: string,
  importedAt: Date,
): Promise<void> => {
  const paymentRepo = manager.getRepository(Payment);
  await paymentRepo.save(
    paymentRepo.create({
      accountId,
      amount: row.amount,
      paymentDate: row.paymentDate,
      numSerie: row.numSerie,
      codCaisse: row.codCaisse,
      numDoc: row.numDoc,
      paymentMethod: row.paymentMethodRaw,
      paymentImportId,
      importedAt,
    }),
  );
};

const fireAudit = (
  actor: PaymentImportActor,
  action:
    | typeof AUDIT_ACTIONS.PAYMENT_IMPORT_COMPLETED
    | typeof AUDIT_ACTIONS.PAYMENT_IMPORT_FAILED,
  importId: string | null,
  payload: Record<string, unknown>,
): void => {
  audit({
    userId: actor.userId,
    username: actor.username,
    action,
    entity: "PAYMENT_IMPORT",
    entityId: importId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    payload,
  }).catch(() => {});
};

/**
 * Imports one manually uploaded IT payment CSV.
 *
 * Flow:
 *   1. Parse and validate the CSV (filename, header, rows).
 *   2. Check whether the filename has already been imported (idempotency).
 *   3. Open a TypeORM transaction.
 *   4. Create the PaymentImport record first — this act as a lock and the
 *      UNIQUE constraint on filename is the final concurrent duplicate guard.
 *      If the constraint is violated, the transaction rolls back and a 409
 *      conflict is returned.
 *   5. For every valid parsed row, find the matching Account by custcode,
 *      resolve the Account's current active Creance (context only — never
 *      persisted on Payment, never mutated), and insert one Payment.
 *      Unmatched rows are counted, not inserted. Rows whose Account has no
 *      active Creance are still inserted and counted in
 *      recordsWithoutActiveCreance.
 *   6. Update the PaymentImport with final counters and status.
 *   7. Commit the transaction.
 *
 * Important invariants:
 *   - No Creance is created, reopened, or modified. The active Creance is
 *     READ ONLY for context (so the import result can report which rows had
 *     no open recovery case). No Creance financial or relance field is touched.
 *   - Payment records are immutable and remain Account-level (no Creance FK).
 *   - Multiple rows with the same grand_compte are all inserted as separate
 *     Payment records (no deduplication).
 */
export const importPaymentFile = async (
  buffer: Buffer,
  filename: string,
  actor: PaymentImportActor,
): Promise<PaymentImportSummary> => {
  // Step 1: parse and validate the entire CSV before any DB write.
  const parsed = parsePaymentCsv(buffer, filename);

  // Step 2: idempotency check — if this filename already exists, refuse.
  // The DB UNIQUE constraint is the final race-condition protection inside
  // the transaction, but a pre-check gives a clean 409 to the caller without
  // spinning a transaction.
  const existingImport = await AppDataSource.getRepository(PaymentImport).findOne({
    where: { filename },
    select: { id: true, status: true },
  });
  if (existingImport) {
    throw new AppError(
      `Payment file "${filename}" has already been imported (${existingImport.status.toLowerCase()}). Duplicate imports are not allowed.`,
      409,
    );
  }

  const importedAt = new Date();
  const unmatchedRows: UnmatchedPaymentRow[] = [];

  try {
    const paymentImport = await AppDataSource.transaction(
      async (manager): Promise<PaymentImport> => {
        const paymentImportRepo = manager.getRepository(PaymentImport);

        // Step 4a: create the import record. The UNIQUE constraint on
        // filename will throw if another concurrent import beat us here.
        const paymentImport = paymentImportRepo.create({
          filename,
          fileDate: parsed.fileDate,
          recordsProcessed: parsed.rowCount,
          recordsImported: 0,
          recordsUnmatched: 0,
          recordsFailed: parsed.errors.length,
          status: "PARTIAL", // will be updated at the end
        });
        await paymentImportRepo.save(paymentImport);

        const counters: PaymentImportCounters = {
          recordsProcessed: parsed.rowCount,
          recordsImported: 0,
          recordsUnmatched: 0,
          recordsFailed: parsed.errors.length,
          recordsWithoutActiveCreance: 0,
        };

        // Step 5: process every valid parsed row.
        for (const row of parsed.rows) {
          const account = await findAccountByCustcode(manager, row.grandCompte);

          if (!account) {
            counters.recordsUnmatched += 1;
            unmatchedRows.push({
              rowNumber: row.rowNumber,
              grandCompte: row.grandCompte,
              amount: row.amount,
              paymentDate: row.paymentDate,
              reason: `No account found with custcode "${row.grandCompte}"`,
            });
            continue;
          }

          try {
            await insertPayment(
              manager,
              row,
              account.id,
              paymentImport.id,
              importedAt,
            );
            counters.recordsImported += 1;

            // Resolve the Account's current active Creance for CONTEXT only.
            // The active Creance id is never persisted on Payment (Payment
            // stays Account-level). If no active Creance exists, the payment
            // is still valid and remains persisted — we only count the
            // situation so the admin can investigate. No Creance is created,
            // reopened, or mutated (steps 6/8/11).
            const activeCreance = await CreancesService.findActiveCreanceForAccount(
              account.id,
              manager,
            );
            if (!activeCreance) {
              counters.recordsWithoutActiveCreance += 1;
            }
          } catch (err) {
            // A DB-level error on a single row should not abort the whole
            // import — count it as a failed row and continue. This keeps the
            // import resilient against one bad row out of many.
            counters.recordsFailed += 1;
            logger.warn(`Payment import row ${row.rowNumber} failed to persist`, {
              filename,
              grandCompte: row.grandCompte,
              reason: err instanceof Error ? err.message : String(err),
            });
          }
        }

        // Step 6: final status and counters.
        paymentImport.status = computeStatus(counters);
        paymentImport.recordsImported = counters.recordsImported;
        paymentImport.recordsUnmatched = counters.recordsUnmatched;
        paymentImport.recordsFailed = counters.recordsFailed;
        paymentImport.recordsWithoutActiveCreance =
          counters.recordsWithoutActiveCreance;

        if (unmatchedRows.length > 0) {
          paymentImport.errorMessage = `${unmatchedRows.length} row(s) had no matching account — see server logs for details.`;
        }

        return paymentImportRepo.save(paymentImport);
      },
    );

    const summary = buildSummary(paymentImport);

    fireAudit(
      actor,
      paymentImport.status === "FAILED"
        ? AUDIT_ACTIONS.PAYMENT_IMPORT_FAILED
        : AUDIT_ACTIONS.PAYMENT_IMPORT_COMPLETED,
      paymentImport.id,
      { ...summary, unmatchedRows },
    );

    logger.info("Payment import finished", { ...summary, unmatchedRows });
    return summary;
  } catch (err) {
    // Re-throw AppError as-is (idempotency conflict, parser errors). For any
    // unexpected error, wrap it so the client never sees raw driver messages.
    if (err instanceof AppError) throw err;
    logger.error("Payment import failed unexpectedly", { filename, err });
    throw new AppError("The payment file could not be processed.", 400);
  }
};

export const PaymentImportService = {
  importPaymentFile,
};
