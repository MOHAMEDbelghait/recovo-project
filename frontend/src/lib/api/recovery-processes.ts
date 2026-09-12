import { apiClient, unwrap } from "@/lib/api/client";
import type {
  RecoveryConditionUpdateInput,
  RecoveryProcess,
  RecoveryProcessUpdateInput,
  RecoveryProcessVersion,
  RecoveryProcessVersionStepsUpdateInput,
} from "@/types/recovery-process";

export const listRecoveryProcesses = async (): Promise<RecoveryProcess[]> => {
  const response = await apiClient.get("/recovery-processes");
  return unwrap<RecoveryProcess[]>(response);
};

export const getRecoveryProcess = async (id: string): Promise<RecoveryProcess> => {
  const response = await apiClient.get(`/recovery-processes/${id}`);
  return unwrap<RecoveryProcess>(response);
};

export const updateRecoveryProcess = async (
  id: string,
  input: RecoveryProcessUpdateInput,
): Promise<RecoveryProcess> => {
  const response = await apiClient.patch(`/recovery-processes/${id}`, input);
  return unwrap<RecoveryProcess>(response);
};

export const updateVersionConditions = async (
  versionId: string,
  input: RecoveryConditionUpdateInput,
): Promise<RecoveryProcessVersion> => {
  const response = await apiClient.patch(`/recovery-processes/versions/${versionId}/conditions`, input);
  return unwrap<RecoveryProcessVersion>(response);
};

export const updateVersionSteps = async (
  versionId: string,
  input: RecoveryProcessVersionStepsUpdateInput,
): Promise<RecoveryProcessVersion> => {
  const response = await apiClient.patch(`/recovery-processes/versions/${versionId}/steps`, input);
  return unwrap<RecoveryProcessVersion>(response);
};
