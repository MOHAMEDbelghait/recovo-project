import { apiClient, unwrap } from "@/lib/api/client";

export interface RelanceVersionRunCounts {
  checked: number;
  advanced: number;
  processName: string;
  versionNumber: number;
}

export interface RelanceRunSummary {
  checked: number;
  advanced: number;
  failed: number;
  byVersion: Record<string, RelanceVersionRunCounts>;
}

export const runRelanceScheduler = async (): Promise<RelanceRunSummary> => {
  const response = await apiClient.post("/relance-scheduler/run");
  return unwrap<RelanceRunSummary>(response);
};
