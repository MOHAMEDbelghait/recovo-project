import { AppDataSource } from "../../config/data-source.js";
import { RecoveryProcessStatus } from "../../constants/recoveryProcess.js";
import { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { ActorType, RELANCE_ACTION_LABELS } from "../../constants/relance.js";
import type { RelanceTrackResponse, RelanceTrackStepResponse } from "./relance-tracks.types.js";

const DEFAULT_PROCESS_NAME = "Default Recovery";

const isValidActionLabel = (value: string): value is RelanceTrackStepResponse["actionLabel"] =>
  RELANCE_ACTION_LABELS.includes(value as RelanceTrackStepResponse["actionLabel"]);

const isValidActor = (value: string): value is ActorType =>
  Object.values(ActorType).includes(value as ActorType);

/**
 * Loads the default recovery process's versions and projects each as a
 * relance "track" for backward-compatible frontend rendering.
 *
 * The legacy A/B/C/D tracks now live as version 1-4 of the default process.
 * Step details (actionLabel, actor) are read from the placeholder step's
 * actionConfig so the visible timeline stays unchanged.
 */
const listTracks = async (): Promise<RelanceTrackResponse[]> => {
  const process = await AppDataSource.getRepository(RecoveryProcess).findOne({
    where: { name: DEFAULT_PROCESS_NAME, status: RecoveryProcessStatus.ACTIVE },
    relations: { versions: { steps: true } },
  });

  if (!process) {
    return [];
  }

  const sortedVersions = [...process.versions].sort((a, b) => a.versionNumber - b.versionNumber);

  return sortedVersions.map((version, idx) => {
    const trackLetter = String.fromCharCode(65 + idx); // A, B, C, D
    const steps = version.steps
      .sort((a, b) => a.stepIndex - b.stepIndex)
      .map((step): RelanceTrackStepResponse => {
        const config = step.actionConfig ? (JSON.parse(step.actionConfig) as Record<string, unknown>) : {};
        const actionLabel = typeof config.legacyActionLabel === "string" && isValidActionLabel(config.legacyActionLabel)
          ? config.legacyActionLabel
          : "COLLECT_DATA_DES";
        const actor = typeof config.legacyActor === "string" && isValidActor(config.legacyActor)
          ? config.legacyActor
          : ActorType.BDC;
        return {
          stepIndex: step.stepIndex,
          daysSinceCreation: step.durationValue,
          actionLabel,
          actor,
        };
      });

    return {
      trackId: `TRACK_${trackLetter}`,
      steps,
    };
  });
};

export const RelanceTracksService = {
  listTracks,
};
