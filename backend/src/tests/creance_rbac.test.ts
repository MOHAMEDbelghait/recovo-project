import { describe, test, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../config/data-source.js";
import { Account } from "../entities/Account.js";
import { Client } from "../entities/Client.js";
import { Creance } from "../entities/Creance.js";
import { Interaction } from "../entities/Interaction.js";
import { RecoveryProcessVersion } from "../entities/RecoveryProcessVersion.js";
import { UserRole } from "../entities/User.js";
import { CreancesService } from "../modules/creances/creances.service.js";
import { FilesService } from "../modules/files/files.service.js";
import { DEFAULT_RECOVERY_VERSION_ORDER } from "../constants/defaultRecoveryProcess.js";
import { InteractionsService } from "../modules/interactions/interactions.service.js";
import { uploadCreanceDocument } from "../modules/files/files.controller.js";
import { audit } from "../utils/auditLogger.js";
import type { AuthRequest } from "../middlewares/auth.middleware.js";
import type { Response } from "express";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
    transaction: vi.fn(),
  },
}));

vi.mock("../utils/auditLogger.js", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../utils/logger.js", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("../modules/notifications/notifications.service.js", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  buildRelanceStepNotification: vi.fn().mockReturnValue({
    type: "RELANCE_STEP_REACHED",
    title: "title",
    message: "message",
  }),
  NotificationsService: {
    notifyPaymentLikely: vi.fn().mockResolvedValue(undefined),
  },
}));

const adminUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "adminuser",
  role: UserRole.ADMIN,
};

const assignedUser = {
  userId: "10000000-0000-0000-0000-000000000001",
  username: "assigned",
  role: UserRole.USER,
};

const otherUser = {
  userId: "20000000-0000-0000-0000-000000000002",
  username: "other",
  role: UserRole.USER,
};

const unassignedUser = {
  userId: "30000000-0000-0000-0000-000000000003",
  username: "unassigned",
  role: UserRole.USER,
};

const targetAssignee = {
  id: "70000000-0000-0000-0000-000000000001",
  isActive: true,
};

const mockClient = (): Client => {
  const client = new Client();
  client.id = "20000000-0000-0000-0000-000000000001";
  client.type = "INDIVIDUAL";
  client.lastName = "BENALI";
  client.firstName = "KARIM";
  client.organizationName = null;
  client.contactName = null;
  client.nameField1 = null;
  client.nameField2 = null;
  client.wilaya = null;
  client.createdAt = new Date();
  client.updatedAt = new Date();
  return client;
};

const mockAccount = (): Account => {
  const account = new Account();
  account.id = "10000000-0000-0000-0000-000000000001";
  account.clientId = mockClient().id;
  account.client = mockClient();
  account.custcode = "CUST001";
  account.phone = null;
  account.commercialCode = null;
  account.csGroup = null;
  account.accountActiveDate = null;
  account.accountSnapshotDeactDate = null;
  account.totalFactureRaw = null;
  account.totalFactureDp = null;
  account.totalFactureCo = null;
  account.paidInvoiceCount = null;
  account.totalGcRaw = null;
  account.createdAt = new Date();
  account.updatedAt = new Date();
  return account;
};

const mockCreance = (overrides: Partial<Creance> = {}): Creance => {
  const creance = new Creance();
  creance.id = "00000000-0000-0000-0000-000000000001";
  creance.accountId = mockAccount().id;
  creance.account = mockAccount();
  creance.assignedUserId = null;
  creance.amount = new Decimal(1000);
  creance.originalAmount = new Decimal(1000);
  creance.unpaidInvoiceCount = 1;
  creance.engagedAmount = new Decimal(0);
  creance.cardNum = null;
  creance.blacklistReason = null;
  creance.status = "PENDING";
  creance.writeOffReason = null;
  creance.writeOffAt = null;
  creance.lastSyncedAt = new Date();
  creance.recoveryProcessVersionId = DEFAULT_RECOVERY_VERSION_ORDER[3];
  creance.relanceStepIndex = 0;
  creance.relanceStepUpdatedAt = null;
  creance.reference = null;
  creance.createdAt = new Date();
  creance.updatedAt = new Date();
  Object.assign(creance, overrides);
  return creance;
};

const createMockRepo = () => ({
  findOne: vi.fn(),
  find: vi.fn(),
  findAndCount: vi.fn().mockResolvedValue([[], 0]),
  save: vi.fn(),
  update: vi.fn(),
  create: vi.fn((x: unknown) => x),
  createQueryBuilder: vi.fn(),
});

const setupRepo = (repo: ReturnType<typeof createMockRepo>) => {
  vi.mocked(AppDataSource.getRepository).mockReturnValue(
    repo as unknown as ReturnType<typeof AppDataSource.getRepository>,
  );
};

// ---------------------------------------------------------------------------
// Creance update RBAC
// ---------------------------------------------------------------------------

describe("CreancesService.update — RBAC", () => {
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = createMockRepo();
    setupRepo(repo);
  });

  const setupUpdate = (
    actingUser: { userId: string; username: string; role: UserRole },
    creance: Creance,
    detailCreance: Creance,
  ) => {
    repo.findOne.mockImplementation((options: any) => {
      const where = options?.where ?? {};
      if (options?.select?.id && !options?.relations) {
        // canAccessCreance: existence for ADMIN, existence + assignment for USER.
        if (actingUser.role === UserRole.ADMIN) {
          return Promise.resolve(where.id ? { id: where.id } : null);
        }
        return Promise.resolve(
          where.assignedUserId === creance.assignedUserId && where.id === creance.id
            ? { id: creance.id }
            : null,
        );
      }
      if (options?.relations) {
        // getById after save: return the post-update projection.
        return Promise.resolve(where.id === creance.id ? detailCreance : null);
      }
      // Service load of the current creance for mutation: return the original.
      return Promise.resolve(where.id === creance.id ? creance : null);
    });
    repo.save.mockImplementation((c: Creance) => Promise.resolve(c));
  };

  test("ADMIN can update any creance", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    const detail = mockCreance({
      assignedUserId: assignedUser.userId,
      status: "IN_PROGRESS",
    });
    setupUpdate(adminUser, creance, detail);

    const result = await CreancesService.update(adminUser, creance.id, {
      status: "IN_PROGRESS",
    });

    expect(result.status).toBe("IN_PROGRESS");
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  test("assigned USER can update their own creance", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    const detail = mockCreance({
      assignedUserId: assignedUser.userId,
      status: "IN_PROGRESS",
    });
    setupUpdate(assignedUser, creance, detail);

    const result = await CreancesService.update(assignedUser, creance.id, {
      status: "IN_PROGRESS",
    });

    expect(result.status).toBe("IN_PROGRESS");
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  test("unassigned USER cannot update an unassigned creance", async () => {
    const creance = mockCreance({ assignedUserId: null });
    setupUpdate(unassignedUser, creance, creance);

    await expect(
      CreancesService.update(unassignedUser, creance.id, {
        blacklistReason: "Disputed",
      }),
    ).rejects.toThrow("Créance not found");

    expect(repo.save).not.toHaveBeenCalled();
  });

  test("USER cannot update another user's creance", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    setupUpdate(otherUser, creance, creance);

    await expect(
      CreancesService.update(otherUser, creance.id, {
        blacklistReason: "Disputed",
      }),
    ).rejects.toThrow("Créance not found");

    expect(repo.save).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Relance-step override RBAC
// ---------------------------------------------------------------------------

describe("CreancesService.setRelanceStep — RBAC", () => {
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = createMockRepo();
    setupRepo(repo);
  });

  const setupRelanceStep = (
    actingUser: { userId: string; username: string; role: UserRole },
    creance: Creance,
    detailCreance: Creance,
  ) => {
    const versionRepo = createMockRepo();
    versionRepo.findOne.mockResolvedValue({
      id: creance.recoveryProcessVersionId,
      steps: [
        { stepIndex: 0, durationValue: 1, durationUnit: "DAY", actionConfig: null },
        { stepIndex: 1, durationValue: 3, durationUnit: "DAY", actionConfig: null },
      ],
    });

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === RecoveryProcessVersion) return versionRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
      return repo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    });

    repo.findOne.mockImplementation((options: any) => {
      const where = options?.where ?? {};
      if (options?.select?.id && !options?.relations) {
        if (actingUser.role === UserRole.ADMIN) {
          return Promise.resolve(where.id ? { id: where.id } : null);
        }
        return Promise.resolve(
          where.assignedUserId === creance.assignedUserId && where.id === creance.id
            ? { id: creance.id }
            : null,
        );
      }
      if (options?.relations?.account?.client) {
        // getById after the override: return the post-override projection.
        return Promise.resolve(where.id === creance.id ? detailCreance : null);
      }
      // Service load of the current creance for mutation: return the original.
      return Promise.resolve(where.id === creance.id ? creance : null);
    });
    repo.update.mockResolvedValue({ affected: 1 });
  };

  test("assigned USER can perform allowed relance-step override", async () => {
    const creance = mockCreance({
      assignedUserId: assignedUser.userId,
      relanceStepIndex: 0,
    });
    const detail = mockCreance({
      assignedUserId: assignedUser.userId,
      relanceStepIndex: 1,
    });
    setupRelanceStep(assignedUser, creance, detail);

    const result = await CreancesService.setRelanceStep(assignedUser, creance.id, 1);

    expect(result.relanceStepIndex).toBe(1);
    expect(repo.update).toHaveBeenCalledWith(
      { id: creance.id },
      { relanceStepIndex: 1, relanceStepUpdatedAt: expect.any(Date) },
    );
  });

  test("unassigned USER cannot perform relance-step override", async () => {
    const creance = mockCreance({ assignedUserId: null });
    setupRelanceStep(unassignedUser, creance, creance);

    await expect(
      CreancesService.setRelanceStep(unassignedUser, creance.id, 1),
    ).rejects.toThrow("Créance not found");

    expect(repo.update).not.toHaveBeenCalled();
  });

  test("other USER cannot perform relance-step override", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    setupRelanceStep(otherUser, creance, creance);

    await expect(
      CreancesService.setRelanceStep(otherUser, creance.id, 1),
    ).rejects.toThrow("Créance not found");

    expect(repo.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Terminal status / transition matrix
// ---------------------------------------------------------------------------

describe("CreancesService.update — terminal and transition matrix enforcement", () => {
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = createMockRepo();
    setupRepo(repo);
  });

  const setupUpdate = (
    actingUser: { userId: string; username: string; role: UserRole },
    creance: Creance,
    detailCreance: Creance,
  ) => {
    repo.findOne.mockImplementation((options: any) => {
      const where = options?.where ?? {};
      if (options?.select?.id && !options?.relations) {
        if (actingUser.role === UserRole.ADMIN) {
          return Promise.resolve(where.id ? { id: where.id } : null);
        }
        return Promise.resolve(
          where.assignedUserId === creance.assignedUserId && where.id === creance.id
            ? { id: creance.id }
            : null,
        );
      }
      if (options?.relations) {
        return Promise.resolve(where.id === creance.id ? detailCreance : null);
      }
      return Promise.resolve(where.id === creance.id ? creance : null);
    });
    repo.save.mockImplementation((c: Creance) => Promise.resolve(c));
  };

  test("terminal status cannot be reopened even by ADMIN", async () => {
    const writtenOff = mockCreance({ status: "WRITTEN_OFF", writeOffReason: "DECEASED" });
    setupUpdate(adminUser, writtenOff, writtenOff);

    await expect(
      CreancesService.update(adminUser, writtenOff.id, { status: "IN_PROGRESS" }),
    ).rejects.toThrow(/not allowed|already WRITTEN_OFF/);

    expect(repo.save).not.toHaveBeenCalled();
  });

  test("terminal status cannot be reopened by assigned USER", async () => {
    const writtenOff = mockCreance({
      status: "WRITTEN_OFF",
      writeOffReason: "DECEASED",
      assignedUserId: assignedUser.userId,
    });
    setupUpdate(assignedUser, writtenOff, writtenOff);

    await expect(
      CreancesService.update(assignedUser, writtenOff.id, { status: "IN_PROGRESS" }),
    ).rejects.toThrow(/not allowed|already WRITTEN_OFF/);

    expect(repo.save).not.toHaveBeenCalled();
  });

  test("existing status-transition matrix is enforced for assigned USER", async () => {
    const creance = mockCreance({
      status: "IN_PROGRESS",
      assignedUserId: assignedUser.userId,
    });

    // allowed transition
    const allowedDetail = mockCreance({
      status: "DISPUTED",
      assignedUserId: assignedUser.userId,
    });
    setupUpdate(assignedUser, creance, allowedDetail);

    await expect(
      CreancesService.update(assignedUser, creance.id, { status: "DISPUTED" }),
    ).resolves.toBeDefined();

    // forbidden destination PENDING is rejected.
    vi.clearAllMocks();
    repo = createMockRepo();
    setupRepo(repo);
    const secondCreance = mockCreance({
      status: "IN_PROGRESS",
      assignedUserId: assignedUser.userId,
    });
    const pendingDetail = mockCreance({
      status: "PENDING",
      assignedUserId: assignedUser.userId,
    });
    setupUpdate(assignedUser, secondCreance, pendingDetail);

    await expect(
      CreancesService.update(assignedUser, secondCreance.id, { status: "PENDING" }),
    ).rejects.toThrow("Status transition from IN_PROGRESS to PENDING is not allowed");

    expect(repo.save).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Admin-only assignment
// ---------------------------------------------------------------------------

describe("CreancesService assignment — ADMIN-only", () => {
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = createMockRepo();
    setupRepo(repo);
  });

  test("assign rejects non-ADMIN users at the service level", async () => {
    const creance = mockCreance();
    repo.findOne.mockResolvedValueOnce(creance).mockResolvedValueOnce(targetAssignee);

    await expect(
      CreancesService.assign(creance.id, targetAssignee.id, assignedUser),
    ).rejects.toThrow("You do not have permission to perform this action");

    expect(repo.findOne).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  test("bulkAssign rejects non-ADMIN users at the service level", async () => {
    await expect(
      CreancesService.bulkAssign(
        { creanceIds: [mockCreance().id], assignedUserId: targetAssignee.id },
        assignedUser,
      ),
    ).rejects.toThrow("You do not have permission to perform this action");

    expect(repo.findOne).not.toHaveBeenCalled();
    expect(repo.find).not.toHaveBeenCalled();
  });

  test("ADMIN can still assign a creance", async () => {
    const creance = mockCreance();
    repo.findOne
      .mockResolvedValueOnce(creance)
      .mockResolvedValueOnce(targetAssignee);
    repo.save.mockResolvedValue({ ...creance, assignedUserId: targetAssignee.id });

    const result = await CreancesService.assign(
      creance.id,
      targetAssignee.id,
      adminUser,
    );

    expect(result.assignedUserId).toBe(targetAssignee.id);
    expect(repo.save).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Interaction RBAC
// ---------------------------------------------------------------------------

describe("InteractionsService — create/edit RBAC", () => {
  let creanceRepo: ReturnType<typeof createMockRepo>;
  let interactionRepo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    creanceRepo = createMockRepo();
    interactionRepo = createMockRepo();

    vi.mocked(AppDataSource.getRepository).mockImplementation((entity: unknown) => {
      if (entity === Creance) return creanceRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
      if (entity === Interaction) return interactionRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
      return {} as never;
    });

    vi.mocked(AppDataSource.transaction).mockImplementation(async (callback: any) => {
      const manager = { getRepository: vi.fn().mockImplementation((entity: unknown) => {
        if (entity === Creance) return creanceRepo;
        if (entity === Interaction) return interactionRepo;
        return {};
      }) };
      return callback(manager);
    });
  });

  const mockInteraction = (overrides: Partial<Interaction> = {}): Interaction => {
    const interaction = new Interaction();
    interaction.id = "4eb7c24d-15f2-4a51-94ea-f322bbc35c0e";
    interaction.creanceId = mockCreance().id;
    interaction.clientId = mockClient().id;
    interaction.type = "CALL";
    interaction.notes = "Notes";
    interaction.promisedAmount = null;
    interaction.promisedDate = null;
    interaction.createdByUserId = assignedUser.userId;
    interaction.createdAt = new Date();
    interaction.updatedAt = new Date();
    Object.assign(interaction, overrides);
    return interaction;
  };

  test("assigned USER can create an interaction", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    creanceRepo.findOne.mockResolvedValueOnce(creance);
    interactionRepo.save.mockImplementation((i: Interaction) =>
      Promise.resolve(Object.assign(i, { createdAt: new Date(), updatedAt: new Date() })),
    );

    const result = await InteractionsService.create(
      assignedUser,
      creance.id,
      { type: "CALL", notes: "Follow-up" },
      null,
      null,
    );

    expect(result.type).toBe("CALL");
    expect(interactionRepo.save).toHaveBeenCalled();
  });

  test("USER cannot create an interaction on an unassigned creance", async () => {
    const creance = mockCreance({ assignedUserId: null });
    creanceRepo.findOne.mockResolvedValueOnce(creance);

    await expect(
      InteractionsService.create(
        unassignedUser,
        creance.id,
        { type: "CALL", notes: "Follow-up" },
        null,
        null,
      ),
    ).rejects.toThrow("You are not assigned to this créance");

    expect(interactionRepo.save).not.toHaveBeenCalled();
  });

  test("USER cannot create an interaction on another user's creance", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    creanceRepo.findOne.mockResolvedValueOnce(creance);

    await expect(
      InteractionsService.create(
        otherUser,
        creance.id,
        { type: "CALL", notes: "Follow-up" },
        null,
        null,
      ),
    ).rejects.toThrow("You are not assigned to this créance");

    expect(interactionRepo.save).not.toHaveBeenCalled();
  });

  test("edit remains creator-or-ADMIN: another USER cannot edit even if assigned", async () => {
    const interaction = mockInteraction({ createdByUserId: assignedUser.userId });
    interactionRepo.findOne.mockResolvedValueOnce(interaction);

    await expect(
      InteractionsService.update(
        otherUser,
        interaction.creanceId,
        interaction.id,
        { notes: "Hijacked" },
        null,
        null,
      ),
    ).rejects.toThrow("You can only edit interactions you created");

    expect(interactionRepo.save).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Document upload RBAC
// ---------------------------------------------------------------------------

describe("Document upload — assignment/role gate unchanged", () => {
  let creanceRepo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    creanceRepo = createMockRepo();
    setupRepo(creanceRepo);

    vi.spyOn(FilesService, "newCreanceDocumentPath").mockReturnValue({
      filerPath: "/creances/creance-id/documents/file-id/contract.pdf",
      fileId: "file-id",
      fileName: "contract.pdf",
    });
    vi.spyOn(FilesService, "uploadFile").mockResolvedValue(undefined);
    vi.spyOn(FilesService, "saveDocumentRecord").mockResolvedValue({
      id: "file-id",
      creanceId: "creance-id",
      filerPath: "/creances/creance-id/documents/file-id/contract.pdf",
      originalFilename: "contract.pdf",
      contentType: "application/pdf",
      size: 1024,
      uploadedByUserId: assignedUser.userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any);
  });

  const makeReq = (
    user: { userId: string; username: string; role: UserRole },
    creance: Creance,
  ): AuthRequest & { file: any } => {
    const req = {
      user,
      params: { creanceId: creance.id },
      file: {
        originalname: "contract.pdf",
        mimetype: "application/pdf",
        size: 1024,
        buffer: Buffer.from("pdf"),
      },
      ip: "127.0.0.1",
      headers: { "user-agent": "test" },
    } as unknown as AuthRequest & { file: any };
    return req;
  };

  const makeRes = () => {
    const res: any = {};
    res.status = vi.fn().mockReturnValue(res);
    res.json = vi.fn().mockReturnValue(res);
    res.setHeader = vi.fn().mockReturnValue(res);
    return res as unknown as Response;
  };

  test("assigned USER can upload a document", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    creanceRepo.findOne.mockResolvedValueOnce(creance);

    const req = makeReq(assignedUser, creance);
    const res = makeRes();

    await uploadCreanceDocument(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(FilesService.uploadFile).toHaveBeenCalled();
  });

  test("ADMIN can upload a document to any creance", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    creanceRepo.findOne.mockResolvedValueOnce(creance);

    const req = makeReq(adminUser, creance);
    const res = makeRes();

    await uploadCreanceDocument(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
  });

  test("other USER cannot upload a document to another user's creance", async () => {
    const creance = mockCreance({ assignedUserId: assignedUser.userId });
    creanceRepo.findOne.mockResolvedValueOnce(creance);

    const req = makeReq(otherUser, creance);
    const res = makeRes();

    await expect(uploadCreanceDocument(req, res)).rejects.toThrow(
      "You are not assigned to this créance",
    );

    expect(FilesService.uploadFile).not.toHaveBeenCalled();
  });

  test("USER cannot upload to an unassigned creance", async () => {
    const creance = mockCreance({ assignedUserId: null });
    creanceRepo.findOne.mockResolvedValueOnce(creance);

    const req = makeReq(unassignedUser, creance);
    const res = makeRes();

    await expect(uploadCreanceDocument(req, res)).rejects.toThrow(
      "You are not assigned to this créance",
    );

    expect(FilesService.uploadFile).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Audit trail
// ---------------------------------------------------------------------------

describe("RBAC-sensitive writes are audited", () => {
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = createMockRepo();
    setupRepo(repo);
  });

  test("assigned USER status change is audited", async () => {
    const creance = mockCreance({
      status: "PENDING",
      assignedUserId: assignedUser.userId,
    });
    const detail = mockCreance({
      status: "IN_PROGRESS",
      assignedUserId: assignedUser.userId,
    });
    repo.findOne.mockImplementation((options: any) => {
      const where = options?.where ?? {};
      if (options?.select?.id && !options?.relations) {
        if (where.assignedUserId === assignedUser.userId && where.id === creance.id) {
          return Promise.resolve({ id: creance.id });
        }
        return Promise.resolve(null);
      }
      if (options?.relations) {
        return Promise.resolve(where.id === creance.id ? detail : null);
      }
      return Promise.resolve(where.id === creance.id ? creance : null);
    });
    repo.save.mockImplementation((c: Creance) => Promise.resolve(c));

    await CreancesService.update(assignedUser, creance.id, { status: "IN_PROGRESS" });

    const auditCalls = vi.mocked(audit).mock.calls;
    const statusAudit = auditCalls.find((call) => call[0].action === "CREANCE_STATUS_CHANGED");
    expect(statusAudit).toBeDefined();
    expect(statusAudit![0].payload).toMatchObject({ oldStatus: "PENDING", newStatus: "IN_PROGRESS" });
  });
});
