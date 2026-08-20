import { apiClient, unwrap } from "@/lib/api/client";
import type { AccountDetail } from "@/types/account";

export const getAccount = async (id: string): Promise<AccountDetail> => {
  const response = await apiClient.get(`/accounts/${id}`);
  return unwrap<AccountDetail>(response);
};
