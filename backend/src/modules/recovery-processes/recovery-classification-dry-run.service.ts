import { In, IsNull } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { ACTIVE_CREANCE_STATUSES } from "../../constants/creanceLifecycle.js";
import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import { CLIENT_TYPE, type ClientType } from "../../entities/Client.js";
import { Creance } from "../../entities/Creance.js";
import { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { classifyRecoveryProcessVersion } from "./recovery-processes.selector.js";

export type DryRunClassification = "MATCHED_UNIQUE" | "AMBIGUOUS" | "NO_MATCH" | "INSUFFICIENT_DATA";

export interface RecoveryClassificationDryRunDetail {
  creanceId: string;
  custcode: string | null;
  status: string;
  amount: number | null;
  customerType: ClientType | null;
  accountHasPhone: boolean | null;
  unpaidInvoiceCount: number | null;
  classification: DryRunClassification;
  selectedProcessId: string | null;
  selectedProcessName: string | null;
  selectedPriority: number | null;
  selectedVersionId: string | null;
  selectedVersionNumber: number | null;
  reason: string | null;
}

export interface RecoveryClassificationDryRunReport {
  generatedAt: string;
  total: number;
  matchedUnique: number;
  noMatch: number;
  ambiguous: number;
  insufficientData: number;
  details: RecoveryClassificationDryRunDetail[];
}

const missingFacts = (creance: Creance): string[] => {
  const missing: string[] = [];
  const amount = Number(creance.amount);
  if (creance.amount === null || creance.amount === undefined || !Number.isFinite(amount)) missing.push("amount");
  if (!Number.isInteger(creance.unpaidInvoiceCount) || creance.unpaidInvoiceCount < 0) missing.push("unpaidInvoiceCount");
  if (!CLIENT_TYPE.includes(creance.account?.client?.type as ClientType)) missing.push("customerType");
  return missing;
};

const baseDetail = (creance: Creance): Omit<RecoveryClassificationDryRunDetail, "classification" | "reason"> => ({
  creanceId: creance.id,
  custcode: creance.account?.custcode ?? null,
  status: creance.status,
  amount: creance.amount === null || creance.amount === undefined ? null : Number(creance.amount),
  customerType: CLIENT_TYPE.includes(creance.account?.client?.type as ClientType)
    ? creance.account.client.type
    : null,
  accountHasPhone: creance.account ? Boolean(creance.account.phone?.trim()) : null,
  unpaidInvoiceCount: Number.isInteger(creance.unpaidInvoiceCount) ? creance.unpaidInvoiceCount : null,
  selectedProcessId: null,
  selectedProcessName: null,
  selectedPriority: null,
  selectedVersionId: null,
  selectedVersionNumber: null,
});

export const runRecoveryClassificationDryRun = async (): Promise<RecoveryClassificationDryRunReport> => {
  const [creances, processes] = await Promise.all([
    AppDataSource.getRepository(Creance).find({
      where: {
        recoveryProcessVersionId: IsNull(),
        status: In([...ACTIVE_CREANCE_STATUSES]),
      },
      relations: { account: { client: true } },
      select: {
        id: true,
        status: true,
        amount: true,
        unpaidInvoiceCount: true,
        recoveryProcessVersionId: true,
        relanceStepIndex: true,
        relanceStepUpdatedAt: true,
        account: {
          id: true,
          custcode: true,
          phone: true,
          client: { id: true, type: true },
        },
      },
      order: { id: "ASC" },
    }),
    AppDataSource.getRepository(RecoveryProcess).find({
      where: { status: RecoveryProcessStatus.ACTIVE },
      relations: { versions: true },
      order: { versions: { versionNumber: "ASC" } },
    }),
  ]);

  const details = creances.map((creance): RecoveryClassificationDryRunDetail => {
    const base = baseDetail(creance);
    const missing = missingFacts(creance);
    if (missing.length > 0) {
      return {
        ...base,
        classification: "INSUFFICIENT_DATA",
        reason: `Missing or invalid required facts: ${missing.join(", ")}`,
      };
    }

    const result = classifyRecoveryProcessVersion({
      amount: Number(creance.amount),
      unpaidInvoiceCount: creance.unpaidInvoiceCount,
      customerType: creance.account.client.type,
      accountHasPhone: Boolean(creance.account.phone?.trim()),
    }, processes);
    if (result.classification === "NO_MATCH") {
      return { ...base, classification: "NO_MATCH", reason: "No active recovery process matches current facts" };
    }
    if (result.classification === "AMBIGUOUS") {
      return {
        ...base,
        classification: "AMBIGUOUS",
        reason: `Multiple processes match priority ${result.matches[0].process.priority}: ${result.matches.map(({ process }) => `${process.id} (${process.name})`).join(", ")}`,
      };
    }
    return {
      ...base,
      classification: "MATCHED_UNIQUE",
      selectedProcessId: result.match.process.id,
      selectedProcessName: result.match.process.name,
      selectedPriority: result.match.process.priority,
      selectedVersionId: result.match.version.id,
      selectedVersionNumber: result.match.version.versionNumber,
      reason: null,
    };
  });

  const count = (classification: DryRunClassification) =>
    details.filter((detail) => detail.classification === classification).length;
  return {
    generatedAt: new Date().toISOString(),
    total: details.length,
    matchedUnique: count("MATCHED_UNIQUE"),
    noMatch: count("NO_MATCH"),
    ambiguous: count("AMBIGUOUS"),
    insufficientData: count("INSUFFICIENT_DATA"),
    details,
  };
};
