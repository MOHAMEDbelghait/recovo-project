import fs from "node:fs";
import { PassThrough } from "node:stream";
import type { Response } from "express";
import { Decimal } from "decimal.js";
import { vi, describe, test, expect, beforeEach } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { Creance } from "../entities/Creance.js";
import { Notification, NotificationType } from "../entities/Notification.js";
import { Payment } from "../entities/Payment.js";
import { User, UserRole } from "../entities/User.js";
import { exportNotification } from "../modules/notifications/notifications.controller.js";
import type { AuthRequest } from "../middlewares/auth.middleware.js";
import {
  NotificationsService,
  createNotification,
} from "../modules/notifications/notifications.service.js";
import { RelanceSchedulerService } from "../modules/relance-scheduler/relance-scheduler.service.js";
import { AppError } from "../utils/AppError.js";
import { DEFAULT_RECOVERY_VERSION_ORDER, DEFAULT_RECOVERY_VERSION_STEPS } from "../constants/defaultRecoveryProcess.js";
import { RecoveryProcess } from "../entities/RecoveryProcess.js";
import { RecoveryProcessVersion } from "../entities/RecoveryProcessVersion.js";
import { RecoveryStepExecution } from "../entities/RecoveryStepExecution.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
    transaction: vi.fn(),
  },
}));

vi.mock("../utils/auditLogger.js", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

const userA = {
  userId: "10000000-0000-0000-0000-000000000001",
  username: "user_a",
  role: UserRole.USER,
};

const userB = {
  userId: "20000000-0000-0000-0000-000000000002",
  username: "user_b",
  role: UserRole.USER,
};

const admin = {
  userId: "30000000-0000-0000-0000-000000000003",
  username: "admin",
  role: UserRole.ADMIN,
};

const makeNotification = (overrides: Partial<Notification> = {}): Notification => {
  const notification = new Notification();
  notification.id = "00000000-0000-0000-0000-000000000000";
  notification.userId = userA.userId;
  notification.type = NotificationType.RELANCE_STEP_ADVANCED;
  notification.title = "Relance advanced";
  notification.message = "A créance moved to the next relance step.";
  notification.relatedCreanceId = null;
  notification.relatedCreanceIds = null;
  notification.isRead = false;
  notification.readAt = null;
  notification.createdAt = new Date("2026-08-23T10:00:00Z");
  Object.assign(notification, overrides);
  return notification;
};

const createMockRepo = () => {
  const stored: Notification[] = [];

  return {
    create: vi.fn((input: Partial<Notification>) => {
      const n = new Notification();
      Object.assign(n, {
        readAt: null,
        relatedCreanceId: null,
        relatedCreanceIds: null,
        isRead: false,
        createdAt: new Date("2026-08-23T10:00:00Z"),
      }, input);
      return n;
    }),
    save: vi.fn((input: Notification | Notification[]) => {
      const items = Array.isArray(input) ? input : [input];
      for (const n of items) {
        const existing = stored.find((s) => s.id === n.id);
        if (existing) {
          Object.assign(existing, n);
        } else {
          if (!n.id || n.id === "00000000-0000-0000-0000-000000000000") {
            n.id = crypto.randomUUID();
          }
          stored.push(n);
        }
      }
      return Promise.resolve(Array.isArray(input) ? input : input);
    }),
    findAndCount: vi.fn(() => {
      const filtered = stored
        .filter((n) => n.userId === listWhere.userId && (listWhere.isRead === undefined || n.isRead === listWhere.isRead))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return Promise.resolve([filtered.slice(listSkip, listSkip + listTake), filtered.length]);
    }),
    findOne: vi.fn(({ where }: { where: Record<string, unknown> }) => {
      const found = stored.find((n) => {
        for (const [key, value] of Object.entries(where)) {
          if ((n as Record<string, unknown>)[key] !== value) return false;
        }
        return true;
      });
      return Promise.resolve(found ?? null);
    }),
    count: vi.fn(({ where }: { where: Record<string, unknown> }) => {
      return Promise.resolve(
        stored.filter((n) => {
          for (const [key, value] of Object.entries(where)) {
            if ((n as Record<string, unknown>)[key] !== value) return false;
          }
          return true;
        }).length,
      );
    }),
    createQueryBuilder: vi.fn(() => {
      let whereClause = "";
      let whereParams: Record<string, unknown> = {};
      let setValues: Record<string, unknown> = {};

      const qb = {
        update: vi.fn(() => qb),
        set: vi.fn((values: Record<string, unknown>) => {
          setValues = values;
          return qb;
        }),
        where: vi.fn((clause: string, params: Record<string, unknown>) => {
          whereClause = clause;
          whereParams = params;
          return qb;
        }),
        execute: vi.fn(() => {
          let matched = 0;
          for (const n of stored) {
            const matchesUser = n.userId === whereParams.userId;
            const matchesRead = n.isRead === whereParams.isRead;
            if (matchesUser && matchesRead) {
              Object.assign(n, setValues);
              matched++;
            }
          }
          return Promise.resolve({ affected: matched });
        }),
      };
      return qb;
    }),
    getStored: () => stored,
  };
};

let listWhere: { userId?: string; isRead?: boolean } = {};
let listSkip = 0;
let listTake = 20;

const mockRepo = createMockRepo();
let schedulerRows: Creance[] = [];
const creancesById = new Map<string, Creance>();
const creanceRepo = {
  find: vi.fn((options?: { where?: { id?: { _value?: string[] } } }) => {
    const ids = options?.where?.id?._value;
    return Promise.resolve(ids ? ids.flatMap((id) => creancesById.get(id) ?? []) : schedulerRows);
  }),
  findOne: vi.fn(({ where }: { where: { id: string } }) => {
    return Promise.resolve(creancesById.get(where.id) ?? null);
  }),
  update: vi.fn((where: { id: string }, values: Partial<Creance>) => {
    const creance = creancesById.get(where.id);
    if (creance) Object.assign(creance, values);
    return Promise.resolve({ affected: creance ? 1 : 0 });
  }),
};
const userRepo = { find: vi.fn().mockResolvedValue([]) };
const paymentRepo = { createQueryBuilder: vi.fn() };

const defaultProcess = {
  id: DEFAULT_RECOVERY_VERSION_ORDER[0].slice(0, -2) + "00",
  name: "Default Recovery",
  status: "ACTIVE",
  versions: DEFAULT_RECOVERY_VERSION_ORDER.map((id, idx) => ({
    id,
    versionNumber: idx + 1,
    conditions: "{}",
    recoveryProcess: { id: DEFAULT_RECOVERY_VERSION_ORDER[0].slice(0, -2) + "00", name: "Default Recovery" },
    steps: (DEFAULT_RECOVERY_VERSION_STEPS[id] ?? []).map((step) => ({
      id: `${id}-step-${step.stepIndex}`,
      stepIndex: step.stepIndex,
      durationValue: step.daysSinceCreation,
      durationUnit: "DAY",
      actionType: "PLACEHOLDER",
      actionConfig: JSON.stringify({ legacyActionLabel: step.actionLabel, legacyActor: step.actor }),
      createdAt: new Date(),
    })),
  })),
};
const versionRepo = { find: vi.fn().mockResolvedValue(defaultProcess.versions) };
const executionRepo = {
  create: vi.fn((value) => value),
  save: vi.fn(async (value) => value),
};
const recoveryProcessRepo = { findOne: vi.fn().mockResolvedValue(defaultProcess) };

const makeCreance = (
  id: string,
  createdAt: Date,
  recoveryProcessVersionId: string = DEFAULT_RECOVERY_VERSION_ORDER[1],
): Creance => Object.assign(new Creance(), {
  id,
  accountId: `account-${id}`,
  account: {
    id: `account-${id}`,
    custcode: `CUST-${id.slice(0, 4)}`,
    client: {
      id: `client-${id}`,
      type: "INDIVIDUAL",
      lastName: `Client-${id.slice(0, 4)}`,
      firstName: "Test",
      organizationName: null,
      contactName: null,
      nameField1: null,
      nameField2: null,
    },
  },
  assignedUserId: userA.userId,
  amount: new Decimal(50_000),
  originalAmount: new Decimal(50_000),
  unpaidInvoiceCount: 1,
  engagedAmount: new Decimal(0),
  cardNum: null,
  blacklistReason: null,
  status: "PENDING",
  writeOffReason: null,
  writeOffAt: null,
  lastSyncedAt: createdAt,
  recoveryProcessVersionId,
  relanceStepIndex: 0,
  relanceStepUpdatedAt: null,
  reference: null,
  createdAt,
  updatedAt: createdAt,
});

const streamText = async (run: (stream: PassThrough) => Promise<void>): Promise<string> => {
  const stream = new PassThrough();
  let output = "";
  stream.on("data", (chunk) => { output += chunk.toString(); });
  await run(stream);
  return output;
};

type MockExportResponse = Response & {
  getHeaders: () => Record<string, string>;
  getBody: () => string;
};

const createMockRes = (): MockExportResponse => {
  const stream = new PassThrough();
  let body = "";
  stream.on("data", (chunk: Buffer) => { body += chunk.toString(); });

  const headers: Record<string, string> = {};

  const res = Object.create(stream);
  res.setHeader = vi.fn((name: string, value: string) => {
    headers[name] = value;
  });
  res.getHeader = (name: string) => headers[name];
  res.getHeaders = () => ({ ...headers });
  res.getBody = () => body;

  return res as unknown as MockExportResponse;
};

const createMockReq = (user: typeof userA, id: string, format: string): AuthRequest =>
  ({ user, params: { id }, query: { format } } as unknown as AuthRequest);

beforeEach(() => {
  vi.clearAllMocks();
  mockRepo.getStored().length = 0;
  listWhere = {};
  listSkip = 0;
  listTake = 20;
  schedulerRows = [];
  creancesById.clear();

  const txManager = {
    getRepository: vi.fn((entity: unknown) => AppDataSource.getRepository(entity)),
  };
  vi.mocked(AppDataSource.transaction).mockImplementation(async (fn: (m: typeof txManager) => Promise<unknown>) => {
    return await fn(txManager);
  });

  vi.mocked(AppDataSource.getRepository).mockImplementation((entity) => {
    if (entity === Notification) return mockRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    if (entity === Creance) return creanceRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    if (entity === Payment) return paymentRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    if (entity === User) return userRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    if (entity === RecoveryProcess) return recoveryProcessRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    if (entity === RecoveryProcessVersion) return versionRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    if (entity === RecoveryStepExecution) return executionRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
    throw new Error(`Unexpected repository requested: ${String(entity)}`);
  });
});

describe("NotificationsService — personal scope", () => {
  test("createNotification stores and returns a notification", async () => {
    const result = await createNotification(
      userA.userId,
      NotificationType.RELANCE_STEP_ADVANCED,
      "Relance advanced",
      "Test message",
      null,
    );

    expect(result.userId).toBe(userA.userId);
    expect(result.type).toBe(NotificationType.RELANCE_STEP_ADVANCED);
    expect(result.isRead).toBe(false);
    expect(result.readAt).toBeNull();
    expect(mockRepo.getStored()).toHaveLength(1);
  });

  test("list only returns notifications that belong to the caller", async () => {
    mockRepo.getStored().push(
      makeNotification({ id: "a-1", userId: userA.userId, createdAt: new Date("2026-08-23T10:00:00Z") }),
      makeNotification({ id: "a-2", userId: userA.userId, createdAt: new Date("2026-08-23T09:00:00Z") }),
      makeNotification({ id: "b-1", userId: userB.userId, createdAt: new Date("2026-08-23T08:00:00Z") }),
    );

    listWhere = { userId: userA.userId };
    const { items } = await NotificationsService.list(userA, { page: 1, limit: 20 });

    expect(items).toHaveLength(2);
    expect(items.map((i) => i.id)).toEqual(["a-1", "a-2"]);
  });

  test("list can filter by isRead", async () => {
    mockRepo.getStored().push(
      makeNotification({ id: "a-1", userId: userA.userId, isRead: true }),
      makeNotification({ id: "a-2", userId: userA.userId, isRead: false }),
    );

    listWhere = { userId: userA.userId, isRead: false };
    const { items } = await NotificationsService.list(userA, { page: 1, limit: 20, isRead: false });

    expect(items).toHaveLength(1);
    expect(items[0].id).toBe("a-2");
  });

  test("list is ordered most recent first", async () => {
    mockRepo.getStored().push(
      makeNotification({ id: "a-2", userId: userA.userId, createdAt: new Date("2026-08-23T09:00:00Z") }),
      makeNotification({ id: "a-1", userId: userA.userId, createdAt: new Date("2026-08-23T11:00:00Z") }),
    );

    listWhere = { userId: userA.userId };
    const { items } = await NotificationsService.list(userA, { page: 1, limit: 20 });

    expect(items.map((i) => i.id)).toEqual(["a-1", "a-2"]);
  });

  test("unreadCount returns only the caller's unread notifications", async () => {
    mockRepo.getStored().push(
      makeNotification({ id: "a-1", userId: userA.userId, isRead: false }),
      makeNotification({ id: "a-2", userId: userA.userId, isRead: false }),
      makeNotification({ id: "a-3", userId: userA.userId, isRead: true }),
      makeNotification({ id: "b-1", userId: userB.userId, isRead: false }),
    );

    const count = await NotificationsService.unreadCount(userA);
    expect(count).toBe(2);
  });

  test("markAsRead updates isRead and readAt for the caller's notification", async () => {
    const before = new Date("2026-08-23T00:00:00Z");
    mockRepo.getStored().push(
      makeNotification({ id: "a-1", userId: userA.userId, isRead: false, readAt: null, createdAt: before }),
      makeNotification({ id: "a-2", userId: userA.userId, isRead: false, readAt: null, createdAt: before }),
    );

    const result = await NotificationsService.markAsRead(userA, "a-1");

    expect(result.isRead).toBe(true);
    expect(typeof result.readAt).toBe("string");
    expect(result.createdAt).toBe(before.toISOString());
    const [first, second] = mockRepo.getStored();
    expect(first!.isRead).toBe(true);
    expect(second!.isRead).toBe(false);
  });

  test("markAsRead returns 404 when the notification belongs to another user", async () => {
    mockRepo.getStored().push(makeNotification({ id: "b-1", userId: userB.userId }));

    await expect(NotificationsService.markAsRead(userA, "b-1")).rejects.toMatchObject({
      statusCode: 404,
      message: "Notification not found",
    });
  });

  test("markAllAsRead only marks the caller's unread notifications", async () => {
    mockRepo.getStored().push(
      makeNotification({ id: "a-1", userId: userA.userId, isRead: false }),
      makeNotification({ id: "a-2", userId: userA.userId, isRead: false }),
      makeNotification({ id: "b-1", userId: userB.userId, isRead: false }),
    );

    const result = await NotificationsService.markAllAsRead(userA);

    expect(result.count).toBe(2);
    expect(mockRepo.getStored().find((n) => n.id === "a-1")?.isRead).toBe(true);
    expect(mockRepo.getStored().find((n) => n.id === "a-2")?.isRead).toBe(true);
    expect(mockRepo.getStored().find((n) => n.id === "b-1")?.isRead).toBe(false);
  });
});

describe("NotificationsService — payment-likely deduplication", () => {
  test("creates one notification for an assigned créance and skips duplicates", async () => {
    userRepo.find.mockResolvedValue([]);

    await NotificationsService.notifyPaymentLikely({
      creanceId: "11111111-1111-1111-1111-111111111111",
      assignedUserId: userA.userId,
      custcode: "CUST-1111",
      clientDisplayName: "Test Client",
      oldAmount: new Decimal(1000),
    });

    const paymentLikely = mockRepo.getStored().filter((n) => n.type === NotificationType.PAYMENT_LIKELY_DETECTED);
    expect(paymentLikely).toHaveLength(1);
    expect(paymentLikely[0].userId).toBe(userA.userId);
    expect(paymentLikely[0].relatedCreanceId).toBe("11111111-1111-1111-1111-111111111111");

    await NotificationsService.notifyPaymentLikely({
      creanceId: "11111111-1111-1111-1111-111111111111",
      assignedUserId: userA.userId,
      custcode: "CUST-1111",
      clientDisplayName: "Test Client",
      oldAmount: new Decimal(1000),
    });

    expect(mockRepo.getStored().filter((n) => n.type === NotificationType.PAYMENT_LIKELY_DETECTED)).toHaveLength(1);
  });

  test("creates one notification per active admin for an unassigned créance and skips duplicates", async () => {
    userRepo.find.mockResolvedValue([{ id: admin.userId }, { id: userB.userId }]);

    await NotificationsService.notifyPaymentLikely({
      creanceId: "22222222-2222-2222-2222-222222222222",
      assignedUserId: null,
      custcode: "CUST-2222",
      clientDisplayName: "Test Client",
      oldAmount: new Decimal(1000),
    });

    const paymentLikely = mockRepo.getStored().filter((n) => n.type === NotificationType.PAYMENT_LIKELY_DETECTED);
    expect(paymentLikely).toHaveLength(2);
    expect(paymentLikely.map((n) => n.userId).sort()).toEqual([admin.userId, userB.userId].sort());

    await NotificationsService.notifyPaymentLikely({
      creanceId: "22222222-2222-2222-2222-222222222222",
      assignedUserId: null,
      custcode: "CUST-2222",
      clientDisplayName: "Test Client",
      oldAmount: new Decimal(1000),
    });

    expect(mockRepo.getStored().filter((n) => n.type === NotificationType.PAYMENT_LIKELY_DETECTED)).toHaveLength(2);
  });

  test("swallows ORA-00001 unique constraint violations from a concurrent insert", async () => {
    userRepo.find.mockResolvedValue([]);
    mockRepo.save.mockRejectedValueOnce(
      new Error("ORA-00001: unique constraint (TEST.PK_NOTIFICATIONS) violated"),
    );

    await expect(
      NotificationsService.notifyPaymentLikely({
        creanceId: "33333333-3333-3333-3333-333333333333",
        assignedUserId: userA.userId,
        custcode: "CUST-3333",
        clientDisplayName: "Test Client",
        oldAmount: new Decimal(1000),
      }),
    ).resolves.not.toThrow();

    expect(mockRepo.save).toHaveBeenCalled();
  });
});

describe("NotificationsService — digest export membership", () => {
  test("routes expose notification-specific export and remove the old daily endpoint", () => {
    const routes = fs.readFileSync(
      new URL("../modules/notifications/notifications.routes.ts", import.meta.url),
      "utf8",
    );
    expect(routes).toContain('"/:id/export"');
    expect(routes).not.toContain('"/daily-digest/export"');
  });

  test("an older digest keeps the first scheduler run's créances after a later run", async () => {
    const firstId = "11111111-1111-1111-1111-111111111111";
    const secondId = "22222222-2222-2222-2222-222222222222";
    const first = makeCreance(firstId, new Date("2026-08-01T00:00:00Z"));
    const second = makeCreance(secondId, new Date("2026-08-20T00:00:00Z"));
    creancesById.set(firstId, first);
    creancesById.set(secondId, second);

    schedulerRows = [first];
    await RelanceSchedulerService.runRelanceCheck(undefined, new Date("2026-08-10T00:00:00Z"));
    await vi.waitFor(() => {
      expect(mockRepo.getStored().filter((n) => n.type === NotificationType.DAILY_ACTION_DIGEST)).toHaveLength(1);
    });
    const firstDigest = mockRepo.getStored().find((n) => n.type === NotificationType.DAILY_ACTION_DIGEST)!;
    expect(firstDigest.relatedCreanceIds).toEqual([firstId]);

    const immediate = await streamText((stream) =>
      NotificationsService.exportNotification(userA, firstDigest.id, { format: "csv" }, stream),
    );
    expect(immediate).toContain("CUST-1111");

    schedulerRows = [second];
    await RelanceSchedulerService.runRelanceCheck(undefined, new Date("2026-09-01T00:00:00Z"));
    await vi.waitFor(() => {
      expect(mockRepo.getStored().filter((n) => n.type === NotificationType.DAILY_ACTION_DIGEST)).toHaveLength(2);
    });

    const olderExport = await streamText((stream) =>
      NotificationsService.exportNotification(userA, firstDigest.id, { format: "csv" }, stream),
    );
    expect(olderExport).toContain("CUST-1111");
    expect(olderExport).not.toContain("CUST-2222");
  });

  test("missing stored créance ids are silently skipped", async () => {
    const existingId = "11111111-1111-1111-1111-111111111111";
    creancesById.set(existingId, makeCreance(existingId, new Date("2026-08-01T00:00:00Z")));
    const digest = makeNotification({
      id: "digest-a",
      type: NotificationType.DAILY_ACTION_DIGEST,
      relatedCreanceIds: [existingId, "99999999-9999-9999-9999-999999999999"],
    });
    mockRepo.getStored().push(digest);

    const output = await streamText((stream) =>
      NotificationsService.exportNotification(userA, digest.id, { format: "csv" }, stream),
    );
    expect(output).toContain("CUST-1111");
  });

  test("a different USER receives 403", async () => {
    const digest = makeNotification({
      id: "digest-a",
      type: NotificationType.DAILY_ACTION_DIGEST,
      relatedCreanceIds: [],
    });
    mockRepo.getStored().push(digest);

    await expect(
      NotificationsService.exportNotification(userB, digest.id, { format: "csv" }, new PassThrough()),
    ).rejects.toMatchObject({ statusCode: 403, message: "Forbidden" });
  });

  test("ADMIN can export another user's digest", async () => {
    const digest = makeNotification({
      id: "digest-a",
      type: NotificationType.DAILY_ACTION_DIGEST,
      relatedCreanceIds: [],
    });
    mockRepo.getStored().push(digest);

    const output = await streamText((stream) =>
      NotificationsService.exportNotification(admin, digest.id, { format: "csv" }, stream),
    );
    expect(output).toContain("Custcode");
  });

  test("exporting a non-digest notification returns 404", async () => {
    const notification = makeNotification({ id: "single-a", type: NotificationType.RELANCE_STEP_ADVANCED });
    mockRepo.getStored().push(notification);

    await expect(
      NotificationsService.exportNotification(userA, notification.id, { format: "csv" }, new PassThrough()),
    ).rejects.toMatchObject({ statusCode: 404, message: "Notification not found" });
  });
});

describe("NotificationsController — digest export response flow", () => {
  const makeDigest = (overrides: Partial<Notification> = {}): Notification =>
    makeNotification({
      id: "digest-export-a",
      userId: userA.userId,
      type: NotificationType.DAILY_ACTION_DIGEST,
      relatedCreanceIds: [],
      ...overrides,
    });

  test("successful CSV export sets file response headers", async () => {
    mockRepo.getStored().push(makeDigest());

    const res = createMockRes();
    await exportNotification(createMockReq(userA, "digest-export-a", "csv"), res);

    const headers = res.getHeaders();
    expect(headers["Content-Type"]).toBe("text/csv; charset=utf-8");
    expect(headers["Content-Disposition"]).toBe('attachment; filename="daily-digest-20260823.csv"');
    expect(res.getBody()).toContain("Custcode");
  });

  test("successful XLSX export sets file response headers", async () => {
    mockRepo.getStored().push(makeDigest());

    const res = createMockRes();
    await exportNotification(createMockReq(userA, "digest-export-a", "xlsx"), res);

    const headers = res.getHeaders();
    expect(headers["Content-Type"]).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(headers["Content-Disposition"]).toBe('attachment; filename="daily-digest-20260823.xlsx"');
  });

  test("filename uses the digest's creation date, not the notification id", async () => {
    mockRepo.getStored().push(makeDigest());

    const res = createMockRes();
    await exportNotification(createMockReq(userA, "digest-export-a", "csv"), res);

    const contentDisposition = res.getHeaders()["Content-Disposition"];
    expect(contentDisposition).toContain("daily-digest-20260823.csv");
    expect(contentDisposition).not.toContain("digest-export-a");
  });

  test("exporting an older digest uses the older digest date", async () => {
    mockRepo.getStored().push(
      makeDigest({
        id: "older-digest",
        createdAt: new Date("2026-08-15T10:00:00Z"),
      }),
    );

    const res = createMockRes();
    await exportNotification(createMockReq(userA, "older-digest", "csv"), res);

    expect(res.getHeaders()["Content-Disposition"]).toBe(
      'attachment; filename="daily-digest-20260815.csv"',
    );
  });

  test("filename calendar date is stable across server timezone (UTC edge case)", async () => {
    // A timestamp late in the UTC day must still map to the same UTC calendar
    // date in the filename, regardless of any local timezone conversion.
    mockRepo.getStored().push(
      makeDigest({
        id: "late-utc-digest",
        createdAt: new Date("2026-08-31T23:30:00Z"),
      }),
    );

    const res = createMockRes();
    await exportNotification(createMockReq(userA, "late-utc-digest", "csv"), res);

    expect(res.getHeaders()["Content-Disposition"]).toBe(
      'attachment; filename="daily-digest-20260831.csv"',
    );
  });

  test("non-owner USER receives clean 403 without file headers", async () => {
    mockRepo.getStored().push(makeDigest({ userId: userB.userId }));

    const res = createMockRes();
    await expect(
      exportNotification(createMockReq(userA, "digest-export-a", "csv"), res),
    ).rejects.toMatchObject({ statusCode: 403, message: "Forbidden" });

    const headers = res.getHeaders();
    expect(headers["Content-Type"]).toBeUndefined();
    expect(headers["Content-Disposition"]).toBeUndefined();
  });

  test("ADMIN can export another user's digest with file headers", async () => {
    mockRepo.getStored().push(makeDigest({ userId: userB.userId }));

    const res = createMockRes();
    await exportNotification(createMockReq(admin, "digest-export-a", "csv"), res);

    const headers = res.getHeaders();
    expect(headers["Content-Type"]).toBe("text/csv; charset=utf-8");
    expect(headers["Content-Disposition"]).toBeDefined();
  });

  test("nonexistent notification receives clean 404 without file headers", async () => {
    const res = createMockRes();
    await expect(
      exportNotification(createMockReq(userA, "99999999-9999-9999-9999-999999999999", "csv"), res),
    ).rejects.toMatchObject({ statusCode: 404, message: "Notification not found" });

    const headers = res.getHeaders();
    expect(headers["Content-Type"]).toBeUndefined();
    expect(headers["Content-Disposition"]).toBeUndefined();
  });

  test("non-digest notification receives clean 404 without file headers", async () => {
    mockRepo.getStored().push(
      makeNotification({ id: "non-digest", userId: userA.userId, type: NotificationType.RELANCE_STEP_ADVANCED }),
    );

    const res = createMockRes();
    await expect(
      exportNotification(createMockReq(userA, "non-digest", "csv"), res),
    ).rejects.toMatchObject({ statusCode: 404, message: "Notification not found" });

    const headers = res.getHeaders();
    expect(headers["Content-Type"]).toBeUndefined();
    expect(headers["Content-Disposition"]).toBeUndefined();
  });

  test("invalid format receives clean 400 without file headers", async () => {
    mockRepo.getStored().push(makeDigest());

    const res = createMockRes();
    await expect(
      exportNotification(createMockReq(userA, "digest-export-a", "pdf" as unknown as "csv"), res),
    ).rejects.toMatchObject({ statusCode: 400, message: "Unsupported export format" });

    const headers = res.getHeaders();
    expect(headers["Content-Type"]).toBeUndefined();
    expect(headers["Content-Disposition"]).toBeUndefined();
  });

  test("existing CSV export contents remain unchanged", async () => {
    const creanceId = "11111111-1111-1111-1111-111111111111";
    creancesById.set(creanceId, makeCreance(creanceId, new Date("2026-08-01T00:00:00Z")));
    mockRepo.getStored().push(
      makeDigest({
        id: "digest-export-b",
        relatedCreanceIds: [creanceId],
      }),
    );

    const res = createMockRes();
    await exportNotification(createMockReq(userA, "digest-export-b", "csv"), res);

    const body = res.getBody();
    expect(body).toContain("Custcode");
    expect(body).toContain("CUST-1111");
    expect(body).toContain("Client");
    expect(body).toContain("Track");
  });
});
