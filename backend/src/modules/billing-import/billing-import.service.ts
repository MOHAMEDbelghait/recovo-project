import { Decimal } from "decimal.js";
import type { EntityManager } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { Account } from "../../entities/Account.js";
import { BillingSyncLog } from "../../entities/BillingSyncLog.js";
import type { BillingSyncStatus } from "../../entities/BillingSyncLog.js";
import { Client } from "../../entities/Client.js";
import type { ClientType } from "../../entities/Client.js";
import { Creance } from "../../entities/Creance.js";
import { isActiveCreanceStatus } from "../../constants/creanceLifecycle.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";
import { selectRecoveryProcessVersion } from "../recovery-processes/recovery-processes.selector.js";
import { AppError } from "../../utils/AppError.js";
import { audit } from "../../utils/auditLogger.js";
import { logger } from "../../utils/logger.js";
import { resolveClientDisplayName } from "../../utils/clientDisplayName.js";
import { CreancesService } from "../creances/creances.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { parseBillingFile, SOURCE_COLUMNS } from "./billing-import.parser.service.js";
import type {
  BillingImportActor,
  BillingImportSummary,
  ParsedBillingFile,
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

const normalizeName = (value: string | null): string | null =>
  value ? value.trim().toLowerCase() : null;

const normalizeAddressForCompare = (value: string | null): string | null =>
  value ? value.trim().replace(/\s+/g, " ").toLowerCase() : null;

const buildIndividualMatchKey = (row: ParsedBillingRow): string | null => {
  if (
    row.birthdate === null ||
    row.address === null ||
    row.nomCompte === null ||
    row.prenomCompte === null
  ) {
    return null;
  }
  const normalizedAddress = normalizeAddressForCompare(row.address)!;
  const names = [normalizeName(row.nomCompte)!, normalizeName(row.prenomCompte)!].sort();
  return `${row.birthdate.toISOString()}|${normalizedAddress}|${names[0]}|${names[1]}`;
};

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

const buildAccountFields = (row: ParsedBillingRow): Partial<Account> => ({
  commercialCode: row.commercialCode,
  csGroup: row.csGroup,
  accountActiveDate: row.accountActiveDate,
  accountSnapshotDeactDate: row.accountSnapshotDeactDate,
  totalFactureRaw: row.totalFactureRaw,
  totalFactureDp: row.totalFactureDp,
  totalFactureCo: row.totalFactureCo,
  paidInvoiceCount: row.paidInvoiceCount,
  totalGcRaw: row.totalGcRaw,
});

type RowCounters = {
  clientsCreated: number;
  accountsCreated: number;
  accountsUpdated: number;
  creancesCreated: number;
  creancesUpdated: number;
  multiCreanceAccountsFound: number;
};

type PaymentLikelyPayload = {
  creanceId: string;
  assignedUserId: string | null;
  custcode: string;
  clientDisplayName: string | null;
  oldAmount: Decimal;
};

const buildPaymentLikelyPayload = (
  creance: Creance,
  newAmount: Decimal,
): PaymentLikelyPayload | null => {
  const oldAmount = creance.amount;

  // Only fire when a previously positive balance has dropped to exactly zero
  // and the créance is not already in a terminal resolved state.
  if (
    !oldAmount.greaterThan(0) ||
    newAmount.comparedTo(0) !== 0 ||
    creance.status === "PAID" ||
    creance.status === "WRITTEN_OFF"
  ) {
    return null;
  }

  return {
    creanceId: creance.id,
    assignedUserId: creance.assignedUserId,
    custcode: creance.account.custcode,
    clientDisplayName: resolveClientDisplayName(creance.account.client),
    oldAmount,
  };
};

/**
 * Upserts one row. Runs inside a transaction because an account/client is a
 * multi-table write (rule 15). Idempotency is keyed on Account.custcode.
 *
 * Billing now works on a CURRENT SNAPSHOT model: every row in the billing
 * export is the account's unpaid invoices TODAY. For each custcode the import
 * finds the existing Account, then looks for its current active Creance.
 *
 *   - 0 active Creances → create a brand-new Creance.
 *   - 1 active Creance  → refresh the billing-owned fields of that Creance.
 *   - >1 active Creances → inconsistent state; fail safely.
 *
 * Billing-owned fields refreshed on an active Creance: amount,
 * originalAmount, unpaidInvoiceCount, engagedAmount, cardNum, blacklistReason,
 * lastSyncedAt. The following are NEVER touched: id, status,
 * assignedUserId, recoveryProcessVersionId, relanceStepIndex, relanceStepUpdatedAt,
 * interaction history, documents, payment records, and payment attribution.
 *
 * `originalAmount` now means "the current total unpaid amount reported by the
 * latest billing snapshot for this Creance" and is updated on every refresh.
 * Account.phone and Client.email are also never touched here — neither exists
 * in the current billing file format.
 */
export const importRow = async (
  manager: EntityManager,
  row: ParsedBillingRow,
  registryCache: Map<string, string>,
  individualCache: Map<string, string>,
  counters: RowCounters,
): Promise<PaymentLikelyPayload | null> => {
  const accountRepo = manager.getRepository(Account);
  const creanceRepo = manager.getRepository(Creance);
  const clientRepo = manager.getRepository(Client);

  if (row.totFactureIn === null) {
    throw new Error(`Row ${row.rowNumber}: ${SOURCE_COLUMNS.totFactureIn} is empty`);
  }
  if (row.custcode === null) {
    throw new Error(`Row ${row.rowNumber}: ${SOURCE_COLUMNS.custcode} is empty`);
  }

  const accountRawFields = buildAccountFields(row);

  const creanceFields = {
    amount: row.totFactureIn,
    originalAmount: row.totFactureIn,
    unpaidInvoiceCount: row.nbreFactureImpayer!,
    engagedAmount: row.montantEng ?? new Decimal(0),
    cardNum: row.cardNum,
    blacklistReason: row.reasonBlacklist,
    lastSyncedAt: new Date(),
  };

  const existingAccount = await accountRepo.findOne({
    where: { custcode: row.custcode },
    relations: { client: true },
    select: { id: true, phone: true, client: { type: true } },
  });

  if (existingAccount) {
    const creances = await creanceRepo.find({
      where: { accountId: existingAccount.id },
      relations: { account: { client: true } },
      select: {
        id: true,
        amount: true,
        status: true,
        assignedUserId: true,
        createdAt: true,
        account: {
          id: true,
          custcode: true,
          client: {
            type: true,
            lastName: true,
            firstName: true,
            organizationName: true,
            contactName: true,
            nameField1: true,
            nameField2: true,
          },
        },
      },
    });
    const currentCreances = creances.filter((creance) =>
      isActiveCreanceStatus(creance.status),
    );

    if (currentCreances.length > 1) {
      counters.multiCreanceAccountsFound += 1;
      throw new AppError(
        `Account ${existingAccount.id} has multiple current créances`,
        409,
      );
    }

    if (currentCreances.length === 0) {
      await CreancesService.guardOneActiveCreancePerAccount(existingAccount.id, manager);
      await accountRepo.update({ id: existingAccount.id }, accountRawFields);
      const versionId = await selectRecoveryProcessVersion({
        amount: Number(row.totFactureIn),
        unpaidInvoiceCount: row.nbreFactureImpayer ?? 0,
        customerType: existingAccount.client.type,
        accountHasPhone: Boolean(existingAccount.phone?.trim()),
      });
      if (!versionId) {
        throw new AppError(
          `No recovery process version matches the créance facts for account ${existingAccount.id}`,
          500,
        );
      }

      const now = new Date();
      await creanceRepo.save(
        creanceRepo.create({
          ...creanceFields,
          recoveryProcessVersionId: versionId,
          relanceStepIndex: 0,
          relanceStepUpdatedAt: now,
          accountId: existingAccount.id,
          status: "PENDING",
          reference: row.referenceBL,
        }),
      );
      counters.accountsUpdated += 1;
      counters.creancesCreated += 1;
      return null;
    }

    const targetCreance = currentCreances[0];
    const paymentPayload = buildPaymentLikelyPayload(targetCreance, row.totFactureIn);
    await accountRepo.update({ id: existingAccount.id }, accountRawFields);
    await creanceRepo.update({ id: targetCreance.id }, creanceFields);
    counters.accountsUpdated += 1;
    counters.creancesUpdated += 1;
    return paymentPayload;
  }

  // Only new accounts need a client resolved — resolving before the custcode
  // check would create a duplicate standalone client on every re-import.
  const type = resolveClientType(row.csType);
  const individualKey = buildIndividualMatchKey(row);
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
  } else if (type === "INDIVIDUAL" && individualKey !== null) {
    clientId = individualCache.get(individualKey) ?? null;
    if (clientId === null) {
      const found = await clientRepo
        .createQueryBuilder("client")
        .select(["client.id"])
        .where("client.type = :type", { type: "INDIVIDUAL" })
        .andWhere("client.birthdate = :birthdate", { birthdate: row.birthdate })
        .andWhere(
          "LOWER(TRIM(REGEXP_REPLACE(client.address, '[[:space:]]+', ' '))) = :normalizedAddress",
          { normalizedAddress: normalizeAddressForCompare(row.address) },
        )
        .andWhere(
          "(LOWER(TRIM(client.lastName)) = :nomA AND LOWER(TRIM(client.firstName)) = :prenomA) OR " +
            "(LOWER(TRIM(client.lastName)) = :prenomA AND LOWER(TRIM(client.firstName)) = :nomA)",
          {
            nomA: normalizeName(row.nomCompte),
            prenomA: normalizeName(row.prenomCompte),
          },
        )
        .getOne();
      clientId = found?.id ?? null;
    }
  }

  if (clientId === null) {
    const client = await clientRepo.save(clientRepo.create(buildClientFields(row)));
    clientId = client.id;
    counters.clientsCreated += 1;
  }
  if (type === "ORGANIZATION" && row.numRegistre !== null) {
    registryCache.set(row.numRegistre, clientId);
  } else if (type === "INDIVIDUAL" && individualKey !== null) {
    individualCache.set(individualKey, clientId);
  }

  const newAccount = await accountRepo.save(
    accountRepo.create({
      clientId,
      custcode: row.custcode,
      ...accountRawFields,
    }),
  );
  counters.accountsCreated += 1;

  const versionId = await selectRecoveryProcessVersion({
    amount: Number(row.totFactureIn),
    unpaidInvoiceCount: row.nbreFactureImpayer ?? 0,
    customerType: type,
    accountHasPhone: false,
  });
  if (!versionId) {
    throw new AppError(
      `No recovery process version matches the créance facts for account ${newAccount.id}`,
      500,
    );
  }

  const now = new Date();
  await creanceRepo.save(
    creanceRepo.create({
      ...creanceFields,
      recoveryProcessVersionId: versionId,
      relanceStepIndex: 0,
      relanceStepUpdatedAt: now,
      accountId: newAccount.id,
      status: "PENDING",
      reference: row.referenceBL,
    }),
  );
  counters.creancesCreated += 1;

  return null;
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
  filename: string,
  actor: BillingImportActor,
): Promise<BillingImportSummary> => {
  const runAt = new Date();

  let parsed: ParsedBillingFile;
  try {
    parsed = await parseBillingFile(buffer, filename);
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

  const { rows } = parsed;

  const counters: RowCounters = {
    clientsCreated: 0,
    accountsCreated: 0,
    accountsUpdated: 0,
    creancesCreated: 0,
    creancesUpdated: 0,
    multiCreanceAccountsFound: 0,
  };
  // registryNumber -> clientId, so multi-account orgs resolve without
  // re-querying, and rows within one run can't miss their own client lookup.
  // Composite individual key -> clientId, for the same reason.
  const registryCache = new Map<string, string>();
  const individualCache = new Map<string, string>();

  let recordsProcessed = 0;
  let skippedZeroUnpaid = 0;
  let failedRows = new Set(parsed.errors.map((e) => e.row)).size;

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

      const paymentPayload = await AppDataSource.transaction((manager) =>
        importRow(manager, row, registryCache, individualCache, counters),
      );

      if (paymentPayload) {
        // Fire-and-forget side effect (rule 16). Notification failure must not
        // affect this row's success or the run's counters.
        NotificationsService.notifyPaymentLikely(paymentPayload).catch(() => {});
      }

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
    accountsCreated: counters.accountsCreated,
    accountsUpdated: counters.accountsUpdated,
    creancesCreated: counters.creancesCreated,
    creancesUpdated: counters.creancesUpdated,
    multiCreanceAccountsFound: counters.multiCreanceAccountsFound,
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
  parseBillingFile,
  importFile,
};
