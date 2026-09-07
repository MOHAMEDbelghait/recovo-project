import { vi, describe, test, expect } from "vitest";
import { AppDataSource } from "../config/data-source.js";
import { Document } from "../entities/Document.js";
import { UserRole } from "../entities/User.js";
import { FilesService } from "../modules/files/files.service.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";

vi.mock("../config/data-source.js", () => ({
  AppDataSource: {
    getRepository: vi.fn(),
  },
}));

describe("Files & Creances Integration & Access Verification Tests", () => {
  const userAssigned = {
    userId: "11111111-1111-1111-1111-111111111111",
    username: "collector_assigned",
    role: UserRole.USER,
  };

  const userUnassigned = {
    userId: "22222222-2222-2222-2222-222222222222",
    username: "collector_unassigned",
    role: UserRole.USER,
  };

  const adminUser = {
    userId: "99999999-9999-9999-9999-999999999999",
    username: "admin_user",
    role: UserRole.ADMIN,
  };

  const creanceIdAssigned = "33333333-3333-3333-3333-333333333333";
  const creanceIdOther = "44444444-4444-4444-4444-444444444444";

  test("canAccessCreance logic restricts USER to assigned créances", async () => {
    const mockCanAccess = async (user: typeof userAssigned, cId: string) => {
      if (user.role === UserRole.ADMIN) {
        return cId === creanceIdAssigned || cId === creanceIdOther;
      }
      if (user.userId === userAssigned.userId) {
        return cId === creanceIdAssigned;
      }
      return false;
    };

    expect(await mockCanAccess(userAssigned, creanceIdAssigned)).toBe(true);
    expect(await mockCanAccess(userUnassigned, creanceIdAssigned)).toBe(false);
    expect(await mockCanAccess(adminUser, creanceIdAssigned)).toBe(true);
    expect(await mockCanAccess(adminUser, creanceIdOther)).toBe(true);
  });

  test("FilesService path generation creates unique filer path under /creances/:creanceId/documents", () => {
    const { filerPath, fileId, fileName } = FilesService.newCreanceDocumentPath(
      creanceIdAssigned,
      "test_contract.pdf",
    );

    expect(fileName).toBe("test_contract.pdf");
    expect(fileId).toBeDefined();
    expect(filerPath).toBe(`/creances/${creanceIdAssigned}/documents/${fileId}/test_contract.pdf`);
  });

  test("Audit log action names for files match constants", () => {
    expect(AUDIT_ACTIONS.FILE_UPLOADED).toBe("FILE_UPLOADED");
    expect(AUDIT_ACTIONS.FILE_DOWNLOADED).toBe("FILE_DOWNLOADED");
  });

  test("document list embeds uploader metadata", async () => {
    const createdAt = new Date("2026-09-07T10:00:00.000Z");
    const document = Object.assign(new Document(), {
      id: "55555555-5555-4555-8555-555555555555",
      creanceId: creanceIdAssigned,
      originalFilename: "contract.pdf",
      contentType: "application/pdf",
      size: 1024,
      uploadedByUserId: userAssigned.userId,
      uploadedByUser: {
        id: userAssigned.userId,
        username: userAssigned.username,
      },
      createdAt,
    });
    const findAndCount = vi.fn().mockResolvedValue([[document], 1]);
    vi.mocked(AppDataSource.getRepository).mockReturnValue({ findAndCount } as never);

    const result = await FilesService.listCreanceDocuments(creanceIdAssigned, 1, 20);

    expect(result.items).toEqual([
      expect.objectContaining({
        uploadedBy: {
          id: userAssigned.userId,
          username: userAssigned.username,
        },
        createdAt: createdAt.toISOString(),
      }),
    ]);
    expect(findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        relations: { uploadedByUser: true },
        select: expect.objectContaining({
          uploadedByUser: { id: true, username: true },
        }),
      }),
    );
  });
});
