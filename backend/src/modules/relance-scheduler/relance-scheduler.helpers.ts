/**
 * Pure helper: given days since a créance's createdAt, return the highest
 * RELANCE_STAGES entry whose threshold has been crossed, or null if none.
 *
 * Exported separately from the service so the tests can exercise the
 * threshold logic without a database.
 */
import { RELANCE_STAGES, type RelanceStage } from "../../constants/relance.js";

export const computeTargetStage = (daysSinceCreation: number): RelanceStage | null => {
  let target: RelanceStage | null = null;
  for (const stage of RELANCE_STAGES) {
    if (daysSinceCreation >= stage.daysSinceCreation) {
      target = stage;
    }
  }
  return target;
};
