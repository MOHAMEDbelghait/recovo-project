import { UserRole } from "../entities/User.js";
import { resolveClientDisplayName, type ClientNameFields } from "../utils/clientDisplayName.js";
import { shouldBypassAssignmentScope } from "../utils/queryScoping.js";
import { ListCreancesQuerySchema, AssignCreanceSchema } from "../modules/creances/creances.types.js";

describe("Scoping & Creances Module Logic Tests", () => {
  describe("Role-based Query Scoping Helper", () => {
    test("ADMIN and SUPER_USER should bypass assignment scope", () => {
      expect(shouldBypassAssignmentScope(UserRole.ADMIN)).toBe(true);
      expect(shouldBypassAssignmentScope(UserRole.SUPER_USER)).toBe(true);
    });

    test("USER should NOT bypass assignment scope", () => {
      expect(shouldBypassAssignmentScope(UserRole.USER)).toBe(false);
    });
  });

  describe("ListCreancesQuerySchema parsing & transformations", () => {
    test("parses unassigned string 'true' to boolean true", () => {
      const parsed = ListCreancesQuerySchema.parse({ unassigned: "true" });
      expect(parsed.unassigned).toBe(true);
    });

    test("parses unassigned string 'false' to boolean false", () => {
      const parsed = ListCreancesQuerySchema.parse({ unassigned: "false" });
      expect(parsed.unassigned).toBe(false);
    });

    test("clamps page and limit bounds", () => {
      const parsed = ListCreancesQuerySchema.parse({ page: "-5", limit: "500" });
      expect(parsed.page).toBe(1);
      expect(parsed.limit).toBe(100);
    });
  });

  describe("AssignCreanceSchema validation", () => {
    test("accepts valid UUID", () => {
      const validUuid = "123e4567-e89b-12d3-a456-426614174000";
      const parsed = AssignCreanceSchema.parse({ assignedUserId: validUuid });
      expect(parsed.assignedUserId).toBe(validUuid);
    });

    test("rejects invalid UUID", () => {
      expect(() => {
        AssignCreanceSchema.parse({ assignedUserId: "invalid-uuid" });
      }).toThrow();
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
      expect(
        resolveClientDisplayName({ ...base, lastName: "BENALI", firstName: "KARIM" }),
      ).toBe("BENALI KARIM");
    });

    test("INDIVIDUAL: missing firstName does not leave a trailing space", () => {
      expect(resolveClientDisplayName({ ...base, lastName: "BENALI" })).toBe("BENALI");
    });

    test("ORGANIZATION with resolved Cs_Group: organizationName, never contactName", () => {
      expect(
        resolveClientDisplayName({
          ...base,
          type: "ORGANIZATION",
          organizationName: "SARL TECHNO DISTRIBUTION",
          contactName: "BENALI KARIM",
        }),
      ).toBe("SARL TECHNO DISTRIBUTION");
    });

    test("ORGANIZATION with HYBRID/TEST fallback: both raw name fields", () => {
      expect(
        resolveClientDisplayName({
          ...base,
          type: "ORGANIZATION",
          nameField1: "EURL ALPHA",
          nameField2: "SERVICES",
        }),
      ).toBe("EURL ALPHA SERVICES");
    });
  });
});
