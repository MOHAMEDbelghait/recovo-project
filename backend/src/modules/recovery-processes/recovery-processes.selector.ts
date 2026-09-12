import { AppDataSource } from "../../config/data-source.js";
import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { evaluateConditions } from "./recovery-processes.evaluator.js";
import type { RecoveryConditionGroup } from "./recovery-processes.types.js";

export interface CreanceFacts {
  amount: number;
  unpaidInvoiceCount: number;
}

/**
 * Evaluates the default recovery process's versions in ascending version order
 * and returns the first version whose conditions match the given facts.
 *
 * This is intentionally narrow: new créances only use the default process in
 * this first architectural step. Future work can generalize selection across
 * multiple processes.
 */
export const selectDefaultRecoveryVersion = async (facts: CreanceFacts): Promise<string | null> => {
  const process = await AppDataSource.getRepository(RecoveryProcess).findOne({
    where: { name: "Default Recovery", status: RecoveryProcessStatus.ACTIVE },
    relations: { versions: true },
  });

  if (!process) {
    return null;
  }

  const sortedVersions = [...process.versions].sort((a, b) => a.versionNumber - b.versionNumber);

  for (const version of sortedVersions) {
    const conditions = JSON.parse(version.conditions) as RecoveryConditionGroup;
    if (evaluateConditions(facts, conditions)) {
      return version.id;
    }
  }

  return null;
};
