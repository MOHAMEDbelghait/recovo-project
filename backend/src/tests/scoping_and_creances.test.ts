import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { UserRole } from "../entities/User.js";
import { resolveClientDisplayName, type ClientNameFields } from "../utils/clientDisplayName.js";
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

  describe("resolveClientDisplayName", () => {
    const base: ClientNameFields = {
      type: "INDIVIDUAL",
      lastName: null,
      firstName: null,
      organizationName: null,
      contactName: null,
      nameField1: null,
      nameField2: null,
    };

    test("INDIVIDUAL: lastName + firstName", () => {
      assert.equal(
        resolveClientDisplayName({ ...base, lastName: "BENALI", firstName: "KARIM" }),
        "BENALI KARIM",
      );
    });

    test("INDIVIDUAL: missing firstName does not leave a trailing space", () => {
      assert.equal(resolveClientDisplayName({ ...base, lastName: "BENALI" }), "BENALI");
    });

    test("ORGANIZATION with resolved Cs_Group: organizationName, never contactName", () => {
      assert.equal(
        resolveClientDisplayName({
          ...base,
          type: "ORGANIZATION",
          organizationName: "SARL TECHNO DISTRIBUTION",
          contactName: "BENALI KARIM",
        }),
        "SARL TECHNO DISTRIBUTION",
      );
    });

    test("ORGANIZATION with HYBRID/TEST fallback: both raw name fields", () => {
      assert.equal(
        resolveClientDisplayName({
          ...base,
          type: "ORGANIZATION",
          nameField1: "EURL ALPHA",
          nameField2: "SERVICES",
        }),
        "EURL ALPHA SERVICES",
      );
    });
  });
});
