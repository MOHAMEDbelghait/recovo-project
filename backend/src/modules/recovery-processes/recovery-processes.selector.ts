import { AppDataSource } from "../../config/data-source.js";
import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { AppError } from "../../utils/AppError.js";
import { evaluateConditions } from "./recovery-processes.evaluator.js";
import type { CreanceFacts } from "./recovery-processes.evaluator.js";
import type { RecoveryConditionGroup } from "./recovery-processes.types.js";

const recoveryProcessRepo = () => AppDataSource.getRepository(RecoveryProcess);

export interface ProcessVersionMatch {
  process: RecoveryProcess;
  version: { id: string; versionNumber: number; conditions: string };
}

export type RecoverySelectionClassification =
  | { classification: "MATCHED_UNIQUE"; match: ProcessVersionMatch }
  | { classification: "AMBIGUOUS"; matches: ProcessVersionMatch[] }
  | { classification: "NO_MATCH" };

/**
 * Selects the applicable recovery-process version for a new créance.
 *
 * Selection rule:
 *   - Only ACTIVE processes participate.
 *   - For each process, the lowest versionNumber whose conditions match is
 *     the candidate for that process.
 *   - Among all matching candidates, the process with the lowest numeric
 *     priority wins (0 is highest priority).
 *   - If two or more processes share the same lowest priority and both match,
 *     the configuration is ambiguous and an error is thrown.
 *   - If no process/version matches, `null` is returned.
 *
 * The old single "Default Recovery" assumption is gone: any active process
 * can win based on its configured conditions and priority.
 */
export const classifyRecoveryProcessVersion = (
  facts: CreanceFacts,
  processes: RecoveryProcess[],
): RecoverySelectionClassification => {
  const matches: ProcessVersionMatch[] = [];

  for (const process of processes) {
    if (process.status !== RecoveryProcessStatus.ACTIVE) continue;
    const sortedVersions = [...process.versions].sort((a, b) => a.versionNumber - b.versionNumber);

    for (const version of sortedVersions) {
      let conditions: RecoveryConditionGroup | null = null;
      try {
        conditions = JSON.parse(version.conditions) as RecoveryConditionGroup;
      } catch {
        conditions = null;
      }
      if (conditions && evaluateConditions(facts, conditions)) {
        matches.push({ process, version });
        break;
      }
    }
  }

  if (matches.length === 0) return { classification: "NO_MATCH" };

  const highestPriority = Math.min(...matches.map((match) => match.process.priority));
  const topMatches = matches.filter((match) => match.process.priority === highestPriority);
  if (topMatches.length > 1) return { classification: "AMBIGUOUS", matches: topMatches };
  return { classification: "MATCHED_UNIQUE", match: topMatches[0] };
};

export const selectRecoveryProcessVersion = async (facts: CreanceFacts): Promise<string | null> => {
  const processes = await recoveryProcessRepo().find({
    where: { status: RecoveryProcessStatus.ACTIVE },
    relations: { versions: true },
    order: { versions: { versionNumber: "ASC" } },
  });
  const result = classifyRecoveryProcessVersion(facts, processes);
  if (result.classification === "AMBIGUOUS") {
    throw new AppError(
      "Ambiguous recovery process configuration: multiple active processes with the same priority match this créance",
      409,
    );
  }
  return result.classification === "MATCHED_UNIQUE" ? result.match.version.id : null;
};
