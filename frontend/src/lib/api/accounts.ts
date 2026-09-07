import { apiClient, unwrap } from "@/lib/api/client";
import type { AccountDetail, AccountStatus } from "@/types/account";

export const getAccount = async (id: string): Promise<AccountDetail> => {
  const response = await apiClient.get(`/accounts/${id}`);
  return unwrap<AccountDetail>(response);
};

export const updateAccountStatus = async (
  id: string,
  status: AccountStatus,
): Promise<{ id: string; status: AccountStatus }> => {
  const response = await apiClient.patch(`/accounts/${id}/status`, { status });
  return unwrap<{ id: string; status: AccountStatus }>(response);
};
