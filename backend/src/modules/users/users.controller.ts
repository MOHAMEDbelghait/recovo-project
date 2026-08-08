import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import * as UsersService from "./users.service.js";
import { audit } from "../../utils/auditLogger.js";
import { AUDIT_ACTIONS } from "../../constants/auditActions.js";

export const list = async (_req: AuthRequest, res: Response) => {
  const users = await UsersService.list();
  res.status(200).json({ success: true, data: users });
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