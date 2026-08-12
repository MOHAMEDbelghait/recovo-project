import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { sendPaginated } from "../../utils/pagination.js";
import * as UsersService from "./users.service.js";
import { UsersPreferencesService } from "./users.preferences.service.js";
import type { ListUsersQuery, UpdateUserPreferencesDto } from "./users.types.js";
import { audit } from "../../utils/auditLogger.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";

export const list = async (req: AuthRequest, res: Response) => {
  // Query params are already validated + coerced by the validateQuery
  // middleware in the route file — the controller receives typed values.
  const query = req.query as unknown as ListUsersQuery;
  const { items, page, limit, total } = await UsersService.list(query);
  sendPaginated(res, items, page, limit, total);
};

export const create = async (req: AuthRequest, res: Response) => {
  const user = await UsersService.create(req.body);

  audit({
    userId: req.user!.userId,
    action: AUDIT_ACTIONS.USER_CREATED,
    entity: "USER",
    entityId: user.id,
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"] as string,
    payload: { username: user.username, role: user.role },
  }).catch(() => {});

  res.status(201).json({ success: true, data: user });
};

export const update = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const user = await UsersService.update(id, req.body, req.user!.userId);

  audit({
    userId: req.user!.userId,
    action: AUDIT_ACTIONS.USER_UPDATED,
    entity: "USER",
    entityId: user.id,
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"] as string,
    payload: req.body,
  }).catch(() => {});

  res.status(200).json({ success: true, data: user });
};

export const deactivate = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const user = await UsersService.deactivate(id, req.user!.userId);

  audit({
    userId: req.user!.userId,
    action: AUDIT_ACTIONS.USER_DEACTIVATED,
    entity: "USER",
    entityId: user.id,
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"] as string,
    payload: { username: user.username },
  }).catch(() => {});

  res.status(200).json({ success: true, data: user });
};

export const getPreferences = async (req: AuthRequest, res: Response) => {
  const data = await UsersPreferencesService.getPreferences(req.user!.userId);
  res.status(200).json({ success: true, data });
};

export const setPreferences = async (req: AuthRequest, res: Response) => {
  const dto = req.body as UpdateUserPreferencesDto;
  const data = await UsersPreferencesService.setPreferences(req.user!.userId, dto);
  res.status(200).json({ success: true, data });
};