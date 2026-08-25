import { apiClient, unwrap, unwrapPaginated } from "@/lib/api/client";
import type { Paginated } from "@/types/api";
import type { Interaction, InteractionType } from "@/types/interaction";

export const listInteractions = async (creanceId: string): Promise<Paginated<Interaction>> => {
  const response = await apiClient.get(`/creances/${creanceId}/interactions`, { params: { page: 1, limit: 100 } });
  return unwrapPaginated<Interaction>(response);
};

export interface CreateInteractionInput {
  type: InteractionType;
  notes: string;
  promisedAmount?: string;
  promisedDate?: string;
}

export const createInteraction = async (creanceId: string, input: CreateInteractionInput): Promise<Interaction> => {
  const response = await apiClient.post(`/creances/${creanceId}/interactions`, input);
  return unwrap<Interaction>(response);
};

export type UpdateInteractionInput = Partial<CreateInteractionInput>;

export const updateInteraction = async (
  creanceId: string,
  interactionId: string,
  input: UpdateInteractionInput,
): Promise<Interaction> => {
  const response = await apiClient.patch(`/creances/${creanceId}/interactions/${interactionId}`, input);
  return unwrap<Interaction>(response);
};
