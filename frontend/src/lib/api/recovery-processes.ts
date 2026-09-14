import { apiClient, unwrap } from "@/lib/api/client";
import type {
  RecoveryConditionUpdateInput,
  RecoveryProcess,
  RecoveryProcessCreateInput,
  RecoveryProcessListItem,
  RecoveryProcessUpdateInput,
  RecoveryProcessVersion,
  RecoveryProcessVersionCreateInput,
  RecoveryProcessVersionStepsUpdateInput,
} from "@/types/recovery-process";

export const listRecoveryProcesses = async (): Promise<RecoveryProcessListItem[]> => {
  const response = await apiClient.get("/recovery-processes");
  return unwrap<RecoveryProcessListItem[]>(response);
};

export const getRecoveryProcess = async (id: string): Promise<RecoveryProcess> => {
  const response = await apiClient.get(`/recovery-processes/${id}`);
  return unwrap<RecoveryProcess>(response);
};

export const createRecoveryProcess = async (
  input: RecoveryProcessCreateInput,
): Promise<RecoveryProcess> => {
  const response = await apiClient.post("/recovery-processes", input);
  return unwrap<RecoveryProcess>(response);
};

export const createRecoveryProcessVersion = async (
  processId: string,
  input: RecoveryProcessVersionCreateInput,
): Promise<RecoveryProcessVersion> => {
  const response = await apiClient.post(`/recovery-processes/${processId}/versions`, input);
  return unwrap<RecoveryProcessVersion>(response);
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
