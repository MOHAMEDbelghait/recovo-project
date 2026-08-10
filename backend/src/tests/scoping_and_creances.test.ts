import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { UserRole } from "../entities/User.js";
import { shouldBypassAssignmentScope } from "../utils/queryScoping.js";
import { ListCreancesQuerySchema, AssignCreanceSchema } from "../modules/creances/creances.types.js";

describe("Scoping & Creances Module Logic Tests", () => {
  describe("Role-based Query Scoping Helper", () => {
    test("ADMIN and SUPER_USER should bypass assignment scope", () => {
      assert.equal(shouldBypassAssignmentScope(UserRole.ADMIN), true);
      assert.equal(shouldBypassAssignmentScope(UserRole.SUPER_USER), true);
    });

    test("USER should NOT bypass assignment scope", () => {
      assert.equal(shouldBypassAssignmentScope(UserRole.USER), false);
    });
  });

  describe("ListCreancesQuerySchema parsing & transformations", () => {
    test("parses unassigned string 'true' to boolean true", () => {
      const parsed = ListCreancesQuerySchema.parse({ unassigned: "true" });
      assert.equal(parsed.unassigned, true);
    });

    test("parses unassigned string 'false' to boolean false", () => {
      const parsed = ListCreancesQuerySchema.parse({ unassigned: "false" });
      assert.equal(parsed.unassigned, false);
    });

    test("clamps page and limit bounds", () => {
      const parsed = ListCreancesQuerySchema.parse({ page: "-5", limit: "500" });
      assert.equal(parsed.page, 1);
      assert.equal(parsed.limit, 100);
    });
  });

  describe("AssignCreanceSchema validation", () => {
    test("accepts valid UUID", () => {
      const validUuid = "123e4567-e89b-12d3-a456-426614174000";
      const parsed = AssignCreanceSchema.parse({ assignedUserId: validUuid });
      assert.equal(parsed.assignedUserId, validUuid);
    });

    test("rejects invalid UUID", () => {
      assert.throws(() => {
        AssignCreanceSchema.parse({ assignedUserId: "invalid-uuid" });
      });
    });
  });
});
