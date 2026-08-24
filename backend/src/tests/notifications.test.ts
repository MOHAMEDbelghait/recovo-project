import { vi, describe, test, expect, beforeEach } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { Notification, NotificationType } from "../entities/Notification.js";
import { UserRole } from "../entities/User.js";
import {
  NotificationsService,
  createNotification,
} from "../modules/notifications/notifications.service.js";
import { AppError } from "../utils/AppError.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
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

const makeNotification = (overrides: Partial<Notification> = {}): Notification => {
  const notification = new Notification();
  notification.id = "00000000-0000-0000-0000-000000000000";
  notification.userId = userA.userId;
  notification.type = NotificationType.RELANCE_STEP_ADVANCED;
  notification.title = "Relance advanced";
  notification.message = "A créance moved to the next relance step.";
  notification.relatedCreanceId = null;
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
      Object.assign(n, { readAt: null, relatedCreanceId: null, isRead: false }, input);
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

beforeEach(() => {
  vi.clearAllMocks();
  mockRepo.getStored().length = 0;
  listWhere = {};
  listSkip = 0;
  listTake = 20;

  vi.mocked(AppDataSource.getRepository).mockImplementation((entity) => {
    if (entity === Notification) return mockRepo as unknown as ReturnType<typeof AppDataSource.getRepository>;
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
    expect(result.readAt).toBeInstanceOf(Date);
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
