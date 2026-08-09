import { z } from "zod";
import type { ClientType } from "../../entities/Client.js";
import type { CreanceStatus } from "../../entities/Creance.js";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

// Clamped rather than rejected (rule 10) — out-of-bounds paging values are a
// UX nuisance, not a client error worth failing on.
export const ListClientsQuerySchema = z.object({
  page: z.coerce.number().int().catch(1).pipe(z.number().min(1)).catch(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .catch(DEFAULT_PAGE_SIZE)
    .pipe(z.number().min(1).max(MAX_PAGE_SIZE))
    .catch(DEFAULT_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE),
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
