import { apiClient, unwrapPaginated, unwrap } from "@/lib/api/client";
import type { ListQuery, Paginated } from "@/types/api";
import type { ClientDetail, ClientSummary } from "@/types/client";

export interface ListClientsQuery extends ListQuery {
  sortBy?: "name" | "computedTotal" | "wilaya" | "createdAt";
  search?: string;
  wilaya?: string;
  type?: "INDIVIDUAL" | "ORGANIZATION";
  minAmount?: 100000 | 200000 | 500000 | 1000000;
  maxAmount?: 100000 | 200000 | 500000 | 1000000;
}

export const listClients = async (query: ListClientsQuery = {}): Promise<Paginated<ClientSummary>> => {
  const response = await apiClient.get("/clients", { params: query });
  return unwrapPaginated<ClientSummary>(response);
};

export const getClient = async (id: string): Promise<ClientDetail> => {
  const response = await apiClient.get(`/clients/${id}`);
  return unwrap<ClientDetail>(response);
};
