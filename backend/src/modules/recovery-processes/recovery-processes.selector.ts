import { AppDataSource } from "../../config/data-source.js";
import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { AppError } from "../../utils/AppError.js";
import { evaluateConditions } from "./recovery-processes.evaluator.js";
import type { CreanceFacts } from "./recovery-processes.evaluator.js";
import type { RecoveryConditionGroup } from "./recovery-processes.types.js";

const recoveryProcessRepo = () => AppDataSource.getRepository(RecoveryProcess);

interface ProcessVersionMatch {
  process: RecoveryProcess;
  version: { id: string; versionNumber: number; conditions: string };
}

/**
 * Selects the applicable recovery-process version for a new créance.
 *
 * Selection rule:
 *   - Only ACTIVE processes participate.
 *   - For each process, the lowest versionNumber whose conditions match is
 *     the candidate for that process.
 *   - Among all matching candidates, the one whose process has the highest
 *     priority wins.
 *   - If two or more processes share the same highest priority and both match,
 *     the configuration is ambiguous and an error is thrown.
 *   - If no process/version matches, `null` is returned.
 *
 * The old single "Default Recovery" assumption is gone: any active process
 * can win based on its configured conditions and priority.
 */
export const selectRecoveryProcessVersion = async (facts: CreanceFacts): Promise<string | null> => {
  const processes = await recoveryProcessRepo().find({
    where: { status: RecoveryProcessStatus.ACTIVE },
    relations: { versions: true },
    order: { versions: { versionNumber: "ASC" } },
  });

  const matches: ProcessVersionMatch[] = [];

  for (const process of processes) {
    const sortedVersions = [...process.versions].sort((a, b) => a.versionNumber - b.versionNumber);

    for (const version of sortedVersions) {
      const conditions = JSON.parse(version.conditions) as RecoveryConditionGroup;
      if (evaluateConditions(facts, conditions)) {
        matches.push({ process, version });
        break;
      }
    }
  }

  if (matches.length === 0) {
    return null;
  }

  const maxPriority = Math.max(...matches.map((match) => match.process.priority));
  const topMatches = matches.filter((match) => match.process.priority === maxPriority);

  if (topMatches.length > 1) {
    throw new AppError(
      "Ambiguous recovery process configuration: multiple active processes with the same priority match this créance",
      409,
    );
  }

  return topMatches[0].version.id;
};
