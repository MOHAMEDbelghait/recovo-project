import { In } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { RecoveryProcess } from "../../entities/RecoveryProcess.js";
import { RecoveryProcessVersion } from "../../entities/RecoveryProcessVersion.js";
import { RecoveryProcessStep } from "../../entities/RecoveryProcessStep.js";
import { Creance } from "../../entities/Creance.js";
import { AppError } from "../../utils/AppError.js";
import { ACTIVE_CREANCE_STATUSES } from "../../constants/creanceLifecycle.js";
import {
  RecoveryActionType,
  RecoveryProcessStatus,
} from "../../constants/recoveryProcess.js";
import type {
  RecoveryProcessInputDto,
  RecoveryProcessUpdateInputDto,
  RecoveryProcessVersionCreateInputDto,
  RecoveryProcessVersionConditionUpdateInputDto,
  RecoveryProcessVersionStepsUpdateInputDto,
  RecoveryProcessDetail,
  RecoveryProcessListItem,
  RecoveryProcessVersionDetail,
} from "./recovery-processes.types.js";
import type { RecoveryConditionGroup } from "./recovery-processes.types.js";

const recoveryProcessRepo = () => AppDataSource.getRepository(RecoveryProcess);
const versionRepo = () => AppDataSource.getRepository(RecoveryProcessVersion);
const creanceRepo = () => AppDataSource.getRepository(Creance);

const toListItem = (process: RecoveryProcess): RecoveryProcessListItem => ({
  id: process.id,
  name: process.name,
  description: process.description,
  status: process.status,
  priority: process.priority,
  createdAt: process.createdAt,
  updatedAt: process.updatedAt,
  createdByUserId: process.createdByUserId,
});

const parseConditions = (raw: string): RecoveryConditionGroup => {
  const parsed = JSON.parse(raw) as RecoveryConditionGroup;
  return parsed;
};

const serializeConditions = (group: RecoveryConditionGroup): string => JSON.stringify(group);

const isOracleUniqueConstraintError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: string; errorNum?: number; driverError?: { code?: string; errorNum?: number } };
  return candidate.code === "ORA-00001" ||
    candidate.errorNum === 1 ||
    candidate.driverError?.code === "ORA-00001" ||
    candidate.driverError?.errorNum === 1;
};

const toVersionDetail = (version: RecoveryProcessVersion): RecoveryProcessVersionDetail => ({
  id: version.id,
  recoveryProcessId: version.recoveryProcessId,
  versionNumber: version.versionNumber,
  isImmutable: Boolean(version.isImmutable),
  createdAt: version.createdAt,
  createdByUserId: version.createdByUserId,
  conditions: parseConditions(version.conditions),
  steps: version.steps.map((step) => ({
    id: step.id,
    stepIndex: step.stepIndex,
    durationValue: step.durationValue,
    durationUnit: step.durationUnit,
    actionType: step.actionType,
    actionConfig: step.actionConfig ? (JSON.parse(step.actionConfig) as Record<string, unknown>) : null,
    createdAt: step.createdAt,
  })),
});

const toDetail = (process: RecoveryProcess): RecoveryProcessDetail => ({
  ...toListItem(process),
  versions: process.versions.map(toVersionDetail),
});

const assertVersionMutable = async (versionId: string): Promise<RecoveryProcessVersion> => {
  const version = await versionRepo().findOne({
    where: { id: versionId },
    relations: { recoveryProcess: true },
  });
  if (!version) {
    throw new AppError("Recovery process version not found", 404);
  }

  if (version.isImmutable) {
    throw new AppError(
      "This recovery process version is immutable and cannot be modified",
      409,
    );
  }

  const usedCount = await creanceRepo().count({
    where: { recoveryProcessVersionId: versionId },
  });
  if (usedCount > 0) {
    // Self-heal the immutable flag so future checks fail fast without a count query.
    await versionRepo().update({ id: versionId }, { isImmutable: true });
    throw new AppError(
      "This recovery process version is already used by at least one créance and cannot be modified",
      409,
    );
  }

  return version;
};

const create = async (
  dto: RecoveryProcessInputDto,
  createdByUserId: string | null,
): Promise<RecoveryProcessDetail> => {
  const savedProcess = await AppDataSource.transaction(async (manager) => {
    const process = manager.getRepository(RecoveryProcess).create({
      name: dto.name,
      description: dto.description ?? null,
      status: RecoveryProcessStatus.ACTIVE,
      priority: dto.priority,
      createdByUserId,
    });
    const saved = await manager.getRepository(RecoveryProcess).save(process);

    const version = manager.getRepository(RecoveryProcessVersion).create({
      recoveryProcessId: saved.id,
      versionNumber: 1,
      conditions: serializeConditions(dto.conditions),
      isImmutable: false,
      createdByUserId,
    });
    const savedVersion = await manager.getRepository(RecoveryProcessVersion).save(version);

    const steps = dto.steps.map((stepDto) =>
      manager.getRepository(RecoveryProcessStep).create({
        recoveryProcessVersionId: savedVersion.id,
        stepIndex: stepDto.stepIndex,
        durationValue: stepDto.durationValue,
        durationUnit: stepDto.durationUnit,
        actionType: stepDto.actionType ?? RecoveryActionType.PLACEHOLDER,
        actionConfig: stepDto.actionConfig ? JSON.stringify(stepDto.actionConfig) : null,
      }),
    );
    await manager.getRepository(RecoveryProcessStep).save(steps);

    return saved;
  });

  const reloaded = await recoveryProcessRepo().findOne({
    where: { id: savedProcess.id },
    relations: { versions: { steps: true } },
  });
  if (!reloaded) {
    throw new AppError("Recovery process not found after creation", 500);
  }

  return toDetail(reloaded);
};

const createVersion = async (
  processId: string,
  dto: RecoveryProcessVersionCreateInputDto,
  createdByUserId: string,
): Promise<RecoveryProcessVersionDetail> => {
  try {
    const savedVersionId = await AppDataSource.transaction(async (manager) => {
      const process = await manager.getRepository(RecoveryProcess).findOne({
        where: { id: processId },
        lock: { mode: "pessimistic_write" },
      });
      if (!process) {
        throw new AppError("Recovery process not found", 404);
      }

      const latestVersion = await manager.getRepository(RecoveryProcessVersion).findOne({
        where: { recoveryProcessId: processId },
        order: { versionNumber: "DESC" },
      });
      const version = manager.getRepository(RecoveryProcessVersion).create({
        recoveryProcessId: processId,
        versionNumber: (latestVersion?.versionNumber ?? 0) + 1,
        conditions: serializeConditions(dto.conditions),
        isImmutable: false,
        createdByUserId,
      });
      const savedVersion = await manager.getRepository(RecoveryProcessVersion).save(version);
      const steps = dto.steps.map((stepDto) => manager.getRepository(RecoveryProcessStep).create({
        recoveryProcessVersionId: savedVersion.id,
        stepIndex: stepDto.stepIndex,
        durationValue: stepDto.durationValue,
        durationUnit: stepDto.durationUnit,
        actionType: stepDto.actionType ?? RecoveryActionType.PLACEHOLDER,
        actionConfig: stepDto.actionConfig ? JSON.stringify(stepDto.actionConfig) : null,
      }));
      await manager.getRepository(RecoveryProcessStep).save(steps);
      return savedVersion.id;
    });

    const reloaded = await versionRepo().findOne({
      where: { id: savedVersionId },
      relations: { steps: true },
    });
    if (!reloaded) {
      throw new AppError("Recovery process version not found after creation", 500);
    }
    return toVersionDetail(reloaded);
  } catch (error) {
    if (isOracleUniqueConstraintError(error)) {
      throw new AppError("A recovery process version was created concurrently. Please retry.", 409);
    }
    throw error;
  }
};

const list = async (): Promise<RecoveryProcessListItem[]> => {
  const processes = await recoveryProcessRepo().find({
    order: { createdAt: "DESC" },
  });
  return processes.map(toListItem);
};

const getById = async (id: string): Promise<RecoveryProcessDetail> => {
  const process = await recoveryProcessRepo().findOne({
    where: { id },
    relations: { versions: { steps: true } },
  });
  if (!process) {
    throw new AppError("Recovery process not found", 404);
  }
  return toDetail(process);
};

const update = async (
  id: string,
  dto: RecoveryProcessUpdateInputDto,
): Promise<RecoveryProcessListItem> => {
  const process = await recoveryProcessRepo().findOne({
    where: { id },
    relations: { versions: true },
  });
  if (!process) {
    throw new AppError("Recovery process not found", 404);
  }

  if (
    dto.status === RecoveryProcessStatus.INACTIVE &&
    process.status !== RecoveryProcessStatus.INACTIVE
  ) {
    const versionIds = (process.versions ?? []).map((version) => version.id);
    if (versionIds.length > 0) {
      const activeUsage = await creanceRepo().count({
        where: {
          recoveryProcessVersionId: In(versionIds),
          status: In([...ACTIVE_CREANCE_STATUSES]),
        },
      });
      if (activeUsage > 0) {
        throw new AppError(
          "Cannot deactivate a recovery process that is currently used by active créances",
          409,
        );
      }
    }
  }

  if (dto.name !== undefined) process.name = dto.name;
  if (dto.description !== undefined) process.description = dto.description;
  if (dto.status !== undefined) process.status = dto.status;
  if (dto.priority !== undefined) process.priority = dto.priority;

  const saved = await recoveryProcessRepo().save(process);
  return toListItem(saved);
};

const updateVersionConditions = async (
  versionId: string,
  dto: RecoveryProcessVersionConditionUpdateInputDto,
): Promise<RecoveryProcessVersionDetail> => {
  const version = await assertVersionMutable(versionId);
  version.conditions = serializeConditions(dto.conditions);
  const saved = await versionRepo().save(version);
  const reloaded = await versionRepo().findOne({
    where: { id: saved.id },
    relations: { steps: true },
  });
  if (!reloaded) {
    throw new AppError("Recovery process version not found after update", 500);
  }
  return toVersionDetail(reloaded);
};

const updateVersionSteps = async (
  versionId: string,
  dto: RecoveryProcessVersionStepsUpdateInputDto,
): Promise<RecoveryProcessVersionDetail> => {
  await assertVersionMutable(versionId);

  await AppDataSource.transaction(async (manager) => {
    await manager.getRepository(RecoveryProcessStep).delete({
      recoveryProcessVersionId: versionId,
    });

    const steps = dto.steps.map((stepDto) =>
      manager.getRepository(RecoveryProcessStep).create({
        recoveryProcessVersionId: versionId,
        stepIndex: stepDto.stepIndex,
        durationValue: stepDto.durationValue,
        durationUnit: stepDto.durationUnit,
        actionType: stepDto.actionType ?? RecoveryActionType.PLACEHOLDER,
        actionConfig: stepDto.actionConfig ? JSON.stringify(stepDto.actionConfig) : null,
      }),
    );
    await manager.getRepository(RecoveryProcessStep).save(steps);
  });

  const reloaded = await versionRepo().findOne({
    where: { id: versionId },
    relations: { steps: true },
  });
  if (!reloaded) {
    throw new AppError("Recovery process version not found after update", 500);
  }
  return toVersionDetail(reloaded);
};

export const RecoveryProcessesService = {
  create,
  createVersion,
  list,
  getById,
  update,
  updateVersionConditions,
  updateVersionSteps,
};
