import type { Response } from "express";
import type { AuthRequest } from "../../middlewares/auth.middleware.js";
import { RecoveryProcessesService } from "./recovery-processes.service.js";
import type {
  RecoveryProcessInputDto,
  RecoveryProcessUpdateInputDto,
  RecoveryProcessVersionCreateInputDto,
  RecoveryProcessVersionConditionUpdateInputDto,
  RecoveryProcessVersionStepsUpdateInputDto,
} from "./recovery-processes.types.js";

export const list = async (req: AuthRequest, res: Response) => {
  const data = await RecoveryProcessesService.list();
  res.status(200).json({ success: true, data });
};

export const create = async (req: AuthRequest, res: Response) => {
  const dto = req.body as RecoveryProcessInputDto;
  const data = await RecoveryProcessesService.create(dto, req.user?.userId ?? null);
  res.status(201).json({ success: true, data });
};

export const createVersion = async (req: AuthRequest, res: Response) => {
  const dto = req.body as RecoveryProcessVersionCreateInputDto;
  const data = await RecoveryProcessesService.createVersion(
    req.params.processId as string,
    dto,
    req.user!.userId,
  );
  res.status(201).json({ success: true, data });
};

export const getById = async (req: AuthRequest, res: Response) => {
  const data = await RecoveryProcessesService.getById(req.params.id as string);
  res.status(200).json({ success: true, data });
};

export const update = async (req: AuthRequest, res: Response) => {
  const dto = req.body as RecoveryProcessUpdateInputDto;
  const data = await RecoveryProcessesService.update(req.params.id as string, dto);
  res.status(200).json({ success: true, data });
};

export const updateVersionConditions = async (req: AuthRequest, res: Response) => {
  const dto = req.body as RecoveryProcessVersionConditionUpdateInputDto;
  const data = await RecoveryProcessesService.updateVersionConditions(req.params.versionId as string, dto);
  res.status(200).json({ success: true, data });
};

export const updateVersionSteps = async (req: AuthRequest, res: Response) => {
  const dto = req.body as RecoveryProcessVersionStepsUpdateInputDto;
  const data = await RecoveryProcessesService.updateVersionSteps(req.params.versionId as string, dto);
  res.status(200).json({ success: true, data });
};
