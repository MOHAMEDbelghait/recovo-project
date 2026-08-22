import { apiClient, unwrap } from "@/lib/api/client";

export type RelanceTrackLetter = "A" | "B" | "C" | "D";

export interface RelanceTrackRunCounts {
  checked: number;
  advanced: number;
}

export interface RelanceRunSummary {
  checked: number;
  advanced: number;
  failed: number;
  byTrack: Record<RelanceTrackLetter, RelanceTrackRunCounts>;
}

export const runRelanceScheduler = async (): Promise<RelanceRunSummary> => {
  const response = await apiClient.post("/relance-scheduler/run");
  return unwrap<RelanceRunSummary>(response);
};
