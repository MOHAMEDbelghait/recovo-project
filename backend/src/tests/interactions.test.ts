import { vi } from "vitest";
import { Decimal } from "decimal.js";
import { AppDataSource } from "../config/data-source.js";
import { Interaction } from "../entities/Interaction.js";
import { UserRole } from "../entities/User.js";
import { InteractionsService } from "../modules/interactions/interactions.service.js";
import { audit } from "../utils/auditLogger.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

vi.mock("../utils/auditLogger.js", () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}));

const adminUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "adminuser",
  role: UserRole.ADMIN,
};

const creatorUser = {
  userId: "10000000-0000-0000-0000-000000000001",
  username: "creator",
  role: UserRole.USER,
};

const otherUser = {
  userId: "20000000-0000-0000-0000-000000000002",
  username: "other",
  role: UserRole.USER,
};

const creanceId = "510b09ec-52c1-476f-a9ad-9a180b29f6b7";
const interactionId = "4eb7c24d-15f2-4a51-94ea-f322bbc35c0e";

const makeInteraction = (overrides: Partial<Interaction> = {}): Interaction => {
  const interaction = new Interaction();
  interaction.id = interactionId;
  interaction.creanceId = creanceId;
  interaction.clientId = "client-1";
  interaction.type = "CALL";
  interaction.notes = "Original notes";
  interaction.promisedAmount = null;
  interaction.promisedDate = null;
  interaction.createdByUserId = creatorUser.userId;
  interaction.createdAt = new Date();
  interaction.updatedAt = new Date();
  Object.assign(interaction, overrides);
  return interaction;
};

describe("InteractionsService — update", () => {
  let mockRepo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockRepo = {
      findOne: vi.fn(),
      save: vi.fn((interaction: Interaction) => Promise.resolve(interaction)),
    };
    vi.mocked(AppDataSource.getRepository).mockReturnValue(mockRepo as unknown as ReturnType<typeof AppDataSource.getRepository>);
  });

  test("creator can edit their own interaction's notes", async () => {
    mockRepo.findOne.mockResolvedValue(makeInteraction());

    const result = await InteractionsService.update(
      creatorUser,
      creanceId,
      interactionId,
      { notes: "Updated notes" },
      null,
      null,
    );

    expect(result.notes).toBe("Updated notes");
    expect(result.type).toBe("CALL");
    expect(typeof result.createdAt).toBe("string");
    expect(typeof result.updatedAt).toBe("string");
    expect(mockRepo.save).toHaveBeenCalledTimes(1);
  });

  test("a different USER gets 403 even if assigned to the créance", async () => {
    mockRepo.findOne.mockResolvedValue(makeInteraction());

    await expect(
      InteractionsService.update(
        otherUser,
        creanceId,
        interactionId,
        { notes: "Updated notes" },
        null,
        null,
      ),
    ).rejects.toThrow("You can only edit interactions you created");

    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  test("ADMIN can edit an interaction regardless of creator", async () => {
    mockRepo.findOne.mockResolvedValue(makeInteraction());

    const result = await InteractionsService.update(
      adminUser,
      creanceId,
      interactionId,
      { notes: "Admin edit" },
      null,
      null,
    );

    expect(result.notes).toBe("Admin edit");
    expect(mockRepo.save).toHaveBeenCalledTimes(1);
  });

  test("editing promisedAmount/promisedDate never changes the créance status", async () => {
    mockRepo.findOne.mockResolvedValue(
      makeInteraction({ promisedAmount: new Decimal(1000), promisedDate: new Date("2026-08-31") }),
    );

    await InteractionsService.update(
      creatorUser,
      creanceId,
      interactionId,
      {
        promisedAmount: "2500.00",
        promisedDate: "2026-09-15",
      },
      null,
      null,
    );

    // update() only touches Interaction; it never calls creanceRepo or
    // CreancesService, so no status change can occur.
    expect(AppDataSource.getRepository).not.toHaveBeenCalledWith(expect.objectContaining({ name: "Creance" }));
  });

  test("empty body returns the standard no-op 400", async () => {
    mockRepo.findOne.mockResolvedValue(makeInteraction());

    await expect(
      InteractionsService.update(
        creatorUser,
        creanceId,
        interactionId,
        {},
        null,
        null,
      ),
    ).rejects.toThrow("No changes provided");

    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  test("editing an interaction under the wrong creanceId returns 404", async () => {
    mockRepo.findOne.mockResolvedValue(null);

    await expect(
      InteractionsService.update(
        creatorUser,
        "wrong-creance-id",
        interactionId,
        { notes: "Updated notes" },
        null,
        null,
      ),
    ).rejects.toThrow("Interaction not found");

    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  test("fires an INTERACTION_MODIFIED audit with old/new values", async () => {
    mockRepo.findOne.mockResolvedValue(makeInteraction());

    await InteractionsService.update(
      creatorUser,
      creanceId,
      interactionId,
      { notes: "Updated notes" },
      "127.0.0.1",
      "test-agent",
    );

    const calls = vi.mocked(audit).mock.calls;
    const auditCall = calls.find((call) => call[0].action === "INTERACTION_MODIFIED");
    expect(auditCall).toBeDefined();
    expect(auditCall![0].payload).toMatchObject({
      creanceId,
      changes: {
        notes: { old: "Original notes", new: "Updated notes" },
      },
    });
  });
});
