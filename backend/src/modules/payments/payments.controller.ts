import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { sendPaginated } from "../../utils/pagination.js";
import { PaymentsService } from "./payments.service.js";
import type { ListAccountPaymentsQuery } from "./payments.types.js";

/**
 * GET /api/accounts/:id/payments
 * Paginated, read-only list of one Account's confirmed Payment transactions.
 * Open to every authenticated user (rule 7 — account detail visibility).
 */
export const listForAccount = async (req: AuthRequest, res: Response) => {
  const accountId = req.params.id as string;
  const { page, limit } = req.query as unknown as ListAccountPaymentsQuery;
  const { items, pagination } = await PaymentsService.listForAccount(
    accountId,
    page,
    limit,
  );
  sendPaginated(res, items, pagination.page, pagination.limit, pagination.total);
};
