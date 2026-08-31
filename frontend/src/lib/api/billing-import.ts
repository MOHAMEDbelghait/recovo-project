import { apiClient, unwrap } from "@/lib/api/client";

export interface BillingImportResult {
  recordsProcessed: number;
  recordsSkipped: number;
  clientsCreated: number;
  accountsCreated: number;
  accountsUpdated: number;
  creancesCreated: number;
  creancesUpdated: number;
  multiCreanceAccountsFound: number;
}

export const importBillingFile = async (file: File): Promise<BillingImportResult> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post("/billing-imports", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return unwrap<BillingImportResult>(response);
};
