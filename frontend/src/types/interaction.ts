export type InteractionType = "SMS" | "CALL" | "EMAIL" | "VISIT" | "COURIER" | "MISE_EN_DEMEURE";

export interface Interaction {
  id: string;
  creanceId: string | null;
  clientId: string;
  type: InteractionType;
  notes: string;
  promisedAmount: string | null;
  promisedDate: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}
