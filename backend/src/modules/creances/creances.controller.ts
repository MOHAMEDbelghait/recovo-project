import type { Response } from "express";
import type { Writable } from "node:stream";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { sendPaginated } from "../../utils/pagination.js";
import { CreancesService } from "./creances.service.js";
import { CreancesExportService } from "./creances.export.service.js";
import { PaymentsService } from "../payments/payments.service.js";
import {
  AssignCreanceSchema,
  type UpdateCreanceInput,
  type SetRelanceStepInput,
  type BulkAssignCreanceInput,
} from "./creances.types.js";
import type { ListCreancesQuery, ExportCreancesQuery } from "./creances.types.js";
import type { ListPaymentsQuery } from "../payments/payments.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  // Query params are already validated + coerced by the validateQuery
  // middleware in the route file — the controller receives typed values.
  const query = req.query as unknown as ListCreancesQuery;
  const { items, page, limit, total } = await CreancesService.list(req.user!, query);
  sendPaginated(res, items, page, limit, total);
};

export const getById = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.id as string;
  const data = await CreancesService.getById(req.user!, creanceId, {
    ipAddress: req.ip ?? null,
    userAgent: (req.headers["user-agent"] as string) ?? null,
  });
  res.status(200).json({ success: true, data });
};

export const assignmentSummary = async (req: AuthRequest, res: Response) => {
  const data = await CreancesService.assignmentSummary();
  res.status(200).json({ success: true, data });
};

export const update = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.id as string;
  const dto = req.body as UpdateCreanceInput;
  const data = await CreancesService.update(req.user!, creanceId, dto);
  res.status(200).json({ success: true, data });
};

export const assign = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.id as string;
  const { assignedUserId } = AssignCreanceSchema.parse(req.body);

  const updatedCreance = await CreancesService.assign(
    creanceId,
    assignedUserId,
    req.user!,
  );

  res.status(200).json({
    success: true,
    data: updatedCreance,
  });
};

export const bulkAssign = async (req: AuthRequest, res: Response) => {
  const dto = req.body as BulkAssignCreanceInput;

  const result = await CreancesService.bulkAssign(dto, req.user!);

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const setRelanceStep = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.id as string;
  const { relanceStepIndex } = req.body as SetRelanceStepInput;

  const data = await CreancesService.setRelanceStep(
    req.user!,
    creanceId,
    relanceStepIndex,
  );

  res.status(200).json({
    success: true,
    data,
  });
};

export const exportCreances = async (req: AuthRequest, res: Response) => {
  const query = req.query as unknown as ExportCreancesQuery;
  const timestamp = new Date().toISOString().split("T")[0];
  const extension = query.format;
  const fileName = `creances-${timestamp}.${extension}`;

  res.setHeader(
    "Content-Type",
    extension === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

  await CreancesExportService.exportCreances(
    req.user!,
    query,
    res as unknown as Writable,
  );
};

/**
 * GET /api/creances/:id/payments
 * Paginated, read-only list of one Créance's confirmed Payment transactions.
 * Visibility follows the broad-read créance detail policy (rule 7); scoping is
 * enforced by `CreancesService.canReadCreance`.
 */
export const payments = async (req: AuthRequest, res: Response) => {
  const creanceId = req.params.id as string;
  const canRead = await CreancesService.canReadCreance(req.user!, creanceId);
  if (!canRead) {
    res.status(404).json({ success: false, message: "Créance not found" });
    return;
  }

  const query = req.query as unknown as ListPaymentsQuery;
  const { items, pagination } = await PaymentsService.listForCreance(
    creanceId,
    query,
  );
  sendPaginated(res, items, pagination.page, pagination.limit, pagination.total);
};
