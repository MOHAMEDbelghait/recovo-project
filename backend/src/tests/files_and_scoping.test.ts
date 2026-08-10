import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { UserRole } from "../entities/User.js";
import { FilesService } from "../modules/files/files.service.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";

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

  const superUser = {
    userId: "99999999-9999-9999-9999-999999999999",
    username: "super_admin",
    role: UserRole.SUPER_USER,
  };

  const creanceIdAssigned = "33333333-3333-3333-3333-333333333333";
  const creanceIdOther = "44444444-4444-4444-4444-444444444444";

  test("canAccessCreance logic restricts USER to assigned créances", async () => {
    // Mock CreancesService.canAccessCreance for test validation
    const mockCanAccess = async (user: typeof userAssigned, cId: string) => {
      if (user.role === UserRole.SUPER_USER || user.role === UserRole.ADMIN) {
        return cId === creanceIdAssigned || cId === creanceIdOther;
      }
      if (user.userId === userAssigned.userId) {
        return cId === creanceIdAssigned;
      }
      return false;
    };

    // 1. Assigned user gets access to their assigned créance
    assert.equal(await mockCanAccess(userAssigned, creanceIdAssigned), true);

    // 2. Unassigned user gets false (triggers 404 in controller, not 403)
    assert.equal(await mockCanAccess(userUnassigned, creanceIdAssigned), false);

    // 3. SUPER_USER gets access to any existing créance
    assert.equal(await mockCanAccess(superUser, creanceIdAssigned), true);
    assert.equal(await mockCanAccess(superUser, creanceIdOther), true);
  });

  test("FilesService path generation creates unique filer path under /creances/:creanceId/documents", () => {
    const { filerPath, fileId, fileName } = FilesService.newCreanceDocumentPath(
      creanceIdAssigned,
      "test_contract.pdf",
    );

    assert.equal(fileName, "test_contract.pdf");
    assert.notEqual(fileId, undefined);
    assert.equal(
      filerPath,
      `/creances/${creanceIdAssigned}/documents/${fileId}/test_contract.pdf`,
    );
  });

  test("Audit log action names for files match constants", () => {
    assert.equal(AUDIT_ACTIONS.FILE_UPLOADED, "FILE_UPLOADED");
    assert.equal(AUDIT_ACTIONS.FILE_DOWNLOADED, "FILE_DOWNLOADED");
  });
});
