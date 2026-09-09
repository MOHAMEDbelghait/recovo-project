import { apiClient, unwrap, unwrapPaginated } from "@/lib/api/client";
import type { ListQuery, Paginated } from "@/types/api";
import type { PaymentImportResult, PaymentListItem } from "@/types/payment";

export interface ListPaymentsQuery extends ListQuery {
  paymentDateFrom?: string;
  paymentDateTo?: string;
  paymentMethod?: string;
}

export const listAccountPayments = async (accountId: string, query: ListPaymentsQuery = {}): Promise<Paginated<PaymentListItem>> => {
  const response = await apiClient.get(`/accounts/${accountId}/payments`, { params: query });
  return unwrapPaginated<PaymentListItem>(response);
};

export const listCreancePayments = async (creanceId: string, query: ListPaymentsQuery = {}): Promise<Paginated<PaymentListItem>> => {
  const response = await apiClient.get(`/creances/${creanceId}/payments`, { params: query });
  return unwrapPaginated<PaymentListItem>(response);
};

export const importPaymentFile = async (file: File): Promise<PaymentImportResult> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post("/payment-imports", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return unwrap<PaymentImportResult>(response);
};
