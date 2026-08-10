import { z } from "zod";
import type { ClientType } from "../../entities/Client.js";
import type { CreanceStatus } from "../../entities/Creance.js";
import { pageSizeSchema } from "../../utils/pagination.js";

export const CLIENT_SORT_FIELDS = ["name", "computedTotal", "wilaya", "createdAt"] as const;
export type ClientSortField = (typeof CLIENT_SORT_FIELDS)[number];

export const ListClientsQuerySchema = pageSizeSchema.extend({
  sortBy: z.enum(CLIENT_SORT_FIELDS).optional(),
  order: z.enum(["asc", "desc"]).optional(),
});

export type ListClientsQuery = z.infer<typeof ListClientsQuerySchema>;

export const ClientIdParamsSchema = z.object({
  id: z.uuid("Client id must be a valid UUID"),
});

export type ClientSummary = {
  id: string;
  type: ClientType;
  lastName: string | null;
  firstName: string | null;
  organizationName: string | null;
  contactName: string | null;
  nameField1: string | null;
  nameField2: string | null;
  registryNumber: string | null;
  wilaya: string | null;
  address: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** SUM of the client's créance amounts, serialized as a fixed-point string. */
  computedTotal: string;
  /** COUNT of the client's créances. */
  accountCount: number;
};

export type ClientCreanceItem = {
  id: string;
  custcode: string;
  amount: string;
  unpaidInvoiceCount: number;
  engagedAmount: string;
  cardNum: string | null;
  blacklistReason: string | null;
  status: CreanceStatus;
  assignedUserId: string | null;
  lastSyncedAt: Date;
};

export type ClientDetail = Omit<ClientSummary, "accountCount"> & {
  creances: ClientCreanceItem[];
};

export type PaginatedClients = {
  items: ClientSummary[];
  page: number;
  limit: number;
  total: number;
};
