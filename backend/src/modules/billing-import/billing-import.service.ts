import { Decimal } from "decimal.js";
import type { EntityManager } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { BillingSyncLog } from "../../entities/BillingSyncLog.js";
import type { BillingSyncStatus } from "../../entities/BillingSyncLog.js";
import { Client } from "../../entities/Client.js";
import type { ClientType } from "../../entities/Client.js";
import { Creance } from "../../entities/Creance.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { logger } from "../../utils/logger.js";
import { parseFile, SOURCE_COLUMNS } from "./billing-import.parser.service.js";
import type {
  BillingImportActor,
  BillingImportSummary,
  ParsedBillingRow,
} from "./billing-import.types.js";

// Cs_Group values that reliably resolve which raw column is the org name.
const ORG_NAME_FIRST_GROUPS = ["SMEP", "KEYACCOUNT"];
const CONTACT_NAME_FIRST_GROUPS = ["OUVRESOC"];

// The export truncates "Organization" — match on the prefix actually present.
const ORGANIZATION_TYPE_PREFIX = "ORGANIZATI";

const resolveClientType = (csType: string | null): ClientType =>
  csType?.toUpperCase().startsWith(ORGANIZATION_TYPE_PREFIX)
    ? "ORGANIZATION"
    : "INDIVIDUAL";

/** Builds the name/identity fields for a brand-new Client from a source row. */
const buildClientFields = (row: ParsedBillingRow): Partial<Client> => {
  const type = resolveClientType(row.csType);
  const base: Partial<Client> = {
    type,
    wilaya: row.wilaya,
    address: row.address,
    registryNumber: type === "ORGANIZATION" ? row.numRegistre : null,
    // birthdate is meaningful only for INDIVIDUAL; always null for ORGANIZATION.
    birthdate: type === "INDIVIDUAL" ? (row.birthdate ?? null) : null,
  };

  if (type === "INDIVIDUAL") {
    return { ...base, lastName: row.nomCompte, firstName: row.prenomCompte };
  }

  const group = row.csGroup?.toUpperCase() ?? "";
  if (ORG_NAME_FIRST_GROUPS.includes(group)) {
    return { ...base, organizationName: row.nomCompte, contactName: row.prenomCompte };
  }
  if (CONTACT_NAME_FIRST_GROUPS.includes(group)) {
    return { ...base, organizationName: row.prenomCompte, contactName: row.nomCompte };
  }

  // HYBRID, TEST, or anything unrecognized: don't guess which column is the
  // org name — keep both raw values so nothing is silently mislabeled.
  return { ...base, nameField1: row.nomCompte, nameField2: row.prenomCompte };
};

type RowCounters = {
  clientsCreated: number;
  creancesCreated: number;
  creancesUpdated: number;
};

/**
 * Upserts one row. Runs inside a transaction because a new créance and its
 * (possibly new) client are a multi-table write (rule 15).
 *
 * Existing créances (matched by custcode) only get their billing-owned fields
 * refreshed — status and clientId are collector-owned state and are never
 * touched here.
 */
const importRow = async (
  manager: EntityManager,
  row: ParsedBillingRow,
  registryCache: Map<string, string>,
  counters: RowCounters,
): Promise<void> => {
  const creanceRepo = manager.getRepository(Creance);
  const clientRepo = manager.getRepository(Client);

  if (row.totFactureIn === null) {
    throw new Error(`Row ${row.rowNumber}: ${SOURCE_COLUMNS.totFactureIn} is empty`);
  }

  const billingFields = {
    amount: row.totFactureIn,
    unpaidInvoiceCount: row.nbreFactureImpayer!,
    engagedAmount: row.montantEng ?? new Decimal(0),
    cardNum: row.cardNum,
    blacklistReason: row.reasonBlacklist,
    lastSyncedAt: new Date(),
    // Raw billing columns — billing-owned, updated on every re-import:
    commercialCode: row.commercialCode,
    csGroup: row.csGroup,
    accountActiveDate: row.accountActiveDate,
    accountSnapshotDeactDate: row.accountSnapshotDeactDate,
    totalFactureRaw: row.totalFactureRaw,
    totalFactureDp: row.totalFactureDp,
    totalFactureCo: row.totalFactureCo,
    paidInvoiceCount: row.paidInvoiceCount,
    totalGcRaw: row.totalGcRaw,
    referenceBL: row.referenceBL,
  };

  const existing = await creanceRepo.findOne({
    where: { custcode: row.custcode! },
    select: { id: true },
  });

  if (existing) {
    await creanceRepo.update({ id: existing.id }, billingFields);
    counters.creancesUpdated += 1;
    return;
  }

  // Only new créances need a client resolved — resolving before the custcode
  // check would create a duplicate standalone client on every re-import.
  const type = resolveClientType(row.csType);
  let clientId: string | null = null;

  if (type === "ORGANIZATION" && row.numRegistre !== null) {
    clientId = registryCache.get(row.numRegistre) ?? null;
    if (clientId === null) {
      const found = await clientRepo.findOne({
        where: { registryNumber: row.numRegistre },
        select: { id: true },
      });
      clientId = found?.id ?? null;
    }
  } else if (type === "ORGANIZATION") {
    // Shouldn't happen per the source data, but handled defensively: treat as
    // a standalone client rather than failing the row.
    logger.warn(
      `Billing import row ${row.rowNumber}: ORGANIZATION row without ${SOURCE_COLUMNS.numRegistre} — creating a standalone client`,
      { custcode: row.custcode },
    );
  }

  if (clientId === null) {
    const client = await clientRepo.save(clientRepo.create(buildClientFields(row)));
    clientId = client.id;
    counters.clientsCreated += 1;
  }
  if (type === "ORGANIZATION" && row.numRegistre !== null) {
    registryCache.set(row.numRegistre, clientId);
  }

  await creanceRepo.save(
    creanceRepo.create({
      ...billingFields,
      custcode: row.custcode!,
      clientId,
      status: "PENDING",
    }),
  );
  counters.creancesCreated += 1;
};

const writeSyncLog = async (
  runAt: Date,
  status: BillingSyncStatus,
  recordsProcessed: number,
  recordsSkipped: number,
  errorMessage: string | null,
): Promise<BillingSyncLog> => {
  const repo = AppDataSource.getRepository(BillingSyncLog);
  return repo.save(
    repo.create({ runAt, status, recordsProcessed, recordsSkipped, errorMessage }),
  );
};

const fireAudit = (
  actor: BillingImportActor,
  action:
    | typeof AUDIT_ACTIONS.BILLING_SYNC_COMPLETED
    | typeof AUDIT_ACTIONS.BILLING_SYNC_FAILED,
  logId: string | null,
  payload: Record<string, unknown>,
): void => {
  audit({
    userId: actor.userId,
    username: actor.username,
    action,
    entity: "BILLING_SYNC",
    entityId: logId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    payload,
  }).catch(() => {});
};

/**
 * Imports one manually uploaded billing export.
 *
 * Each row is processed independently so a single bad row can't abort the
 * whole file — failures are counted, logged with their row number, and the
 * run is recorded as PARTIAL. Deliberately NOT one all-or-nothing transaction
 * across the file (rule 15): a partial import with a clear log entry beats an
 * all-or-nothing failure on one bad row out of hundreds.
 */
const importFile = async (
  buffer: Buffer,
  actor: BillingImportActor,
): Promise<BillingImportSummary> => {
  const runAt = new Date();

  let rows: ParsedBillingRow[];
  try {
    rows = await parseFile(buffer);
  } catch (err) {
    const message = err instanceof AppError ? err.message : "Unreadable billing export";
    if (!(err instanceof AppError)) {
      logger.error("Billing import failed before any row was processed", { err });
    }
    await writeSyncLog(runAt, "FAILED", 0, 0, message);
    fireAudit(actor, AUDIT_ACTIONS.BILLING_SYNC_FAILED, null, { errorMessage: message });
    throw err instanceof AppError
      ? err
      : new AppError("The billing export could not be processed.", 400);
  }

  const counters: RowCounters = {
    clientsCreated: 0,
    creancesCreated: 0,
    creancesUpdated: 0,
  };
  // registryNumber -> clientId, so multi-account orgs resolve without
  // re-querying, and rows within one run can't miss their own client lookup.
  const registryCache = new Map<string, string>();

  let recordsProcessed = 0;
  let skippedZeroUnpaid = 0;
  let failedRows = 0;

  for (const row of rows) {
    try {
      if (row.nbreFactureImpayer === null) {
        throw new Error(
          `Row ${row.rowNumber}: ${SOURCE_COLUMNS.nbreFactureImpayer} is empty`,
        );
      }
      // Nothing left to collect on this account — expected, not an error.
      if (row.nbreFactureImpayer === 0) {
        skippedZeroUnpaid += 1;
        continue;
      }

      await AppDataSource.transaction((manager) =>
        importRow(manager, row, registryCache, counters),
      );
      recordsProcessed += 1;
    } catch (err) {
      failedRows += 1;
      logger.warn(`Billing import: row ${row.rowNumber} skipped after an error`, {
        custcode: row.custcode,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const recordsSkipped = skippedZeroUnpaid + failedRows;
  const status: BillingSyncStatus =
    failedRows === 0 ? "SUCCESS" : recordsProcessed > 0 ? "PARTIAL" : "FAILED";
  const errorMessage =
    failedRows === 0
      ? null
      : `${failedRows} row(s) failed and were skipped — see server logs for row numbers.`;

  const log = await writeSyncLog(
    runAt,
    status,
    recordsProcessed,
    recordsSkipped,
    errorMessage,
  );

  const summary: BillingImportSummary = {
    recordsProcessed,
    recordsSkipped,
    clientsCreated: counters.clientsCreated,
    creancesCreated: counters.creancesCreated,
    creancesUpdated: counters.creancesUpdated,
  };

  fireAudit(
    actor,
    status === "FAILED"
      ? AUDIT_ACTIONS.BILLING_SYNC_FAILED
      : AUDIT_ACTIONS.BILLING_SYNC_COMPLETED,
    log.id,
    { ...summary, status },
  );

  logger.info("Billing import finished", { status, ...summary });
  return summary;
};

export const BillingImportService = {
  parseFile,
  importFile,
};
