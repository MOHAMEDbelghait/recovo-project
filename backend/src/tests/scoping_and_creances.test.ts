import { UserRole } from "../entities/User.js";
import { resolveClientDisplayName, type ClientNameFields } from "../utils/clientDisplayName.js";
import { shouldBypassAssignmentScope } from "../utils/queryScoping.js";
import {
  ListCreancesQuerySchema,
  AssignCreanceSchema,
  BulkAssignCreanceSchema,
  UpdateCreanceSchema,
} from "../modules/creances/creances.types.js";
import { ListClientsQuerySchema } from "../modules/clients/clients.types.js";
import { AMOUNT_FILTER_THRESHOLDS } from "../constants/amountFilters.js";

describe("Scoping & Creances Module Logic Tests", () => {
  describe("Role-based Query Scoping Helper", () => {
    test("ADMIN should bypass assignment scope", () => {
      expect(shouldBypassAssignmentScope(UserRole.ADMIN)).toBe(true);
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

    test("accepts the all-assigned assignment scope", () => {
      const parsed = ListCreancesQuerySchema.parse({ assignmentScope: "all-assigned" });
      expect(parsed.assignmentScope).toBe("all-assigned");
    });

    test("accepts the all assignment scope", () => {
      const parsed = ListCreancesQuerySchema.parse({ assignmentScope: "all" });
      expect(parsed.assignmentScope).toBe("all");
    });

    test("rejects unknown assignment scopes", () => {
      expect(() => ListCreancesQuerySchema.parse({ assignmentScope: "some-unknown" })).toThrow();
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

  describe("BulkAssignCreanceSchema validation", () => {
    const validUuid1 = "123e4567-e89b-12d3-a456-426614174001";
    const validUuid2 = "123e4567-e89b-12d3-a456-426614174002";
    const validUserId = "123e4567-e89b-12d3-a456-426614174003";

    test("accepts valid bulk assignment request", () => {
      const parsed = BulkAssignCreanceSchema.parse({
        creanceIds: [validUuid1, validUuid2],
        assignedUserId: validUserId,
      });
      expect(parsed.creanceIds).toEqual([validUuid1, validUuid2]);
      expect(parsed.assignedUserId).toBe(validUserId);
    });

    test("rejects empty creanceIds array", () => {
      expect(() =>
        BulkAssignCreanceSchema.parse({
          creanceIds: [],
          assignedUserId: validUserId,
        }),
      ).toThrow();
    });

    test("rejects duplicate creanceIds", () => {
      expect(() =>
        BulkAssignCreanceSchema.parse({
          creanceIds: [validUuid1, validUuid1],
          assignedUserId: validUserId,
        }),
      ).toThrow();
    });

    test("rejects invalid UUID in creanceIds", () => {
      expect(() =>
        BulkAssignCreanceSchema.parse({
          creanceIds: [validUuid1, "not-a-uuid"],
          assignedUserId: validUserId,
        }),
      ).toThrow();
    });

    test("rejects invalid assignedUserId", () => {
      expect(() =>
        BulkAssignCreanceSchema.parse({
          creanceIds: [validUuid1],
          assignedUserId: "not-a-uuid",
        }),
      ).toThrow();
    });

    test("rejects more than 100 creanceIds", () => {
      const manyIds = Array.from({ length: 101 }, (_, i) =>
        `123e4567-e89b-12d3-a456-${i.toString().padStart(12, "0")}`,
      );
      expect(() =>
        BulkAssignCreanceSchema.parse({
          creanceIds: manyIds,
          assignedUserId: validUserId,
        }),
      ).toThrow();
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

  describe("UpdateCreanceSchema write-off validation", () => {
    test("accepts status WRITTEN_OFF with a valid writeOffReason", () => {
      const parsed = UpdateCreanceSchema.parse({
        status: "WRITTEN_OFF",
        writeOffReason: "CONFIRMED_FRAUD",
      });
      expect(parsed.status).toBe("WRITTEN_OFF");
      expect(parsed.writeOffReason).toBe("CONFIRMED_FRAUD");
    });

    test("rejects status WRITTEN_OFF without writeOffReason", () => {
      expect(() => UpdateCreanceSchema.parse({ status: "WRITTEN_OFF" })).toThrow();
    });

    test("rejects writeOffReason when status is not WRITTEN_OFF", () => {
      expect(() =>
        UpdateCreanceSchema.parse({ status: "PAID", writeOffReason: "CONFIRMED_FRAUD" }),
      ).toThrow();
    });

    test("rejects writeOffReason when status is omitted", () => {
      expect(() => UpdateCreanceSchema.parse({ writeOffReason: "DECEASED" })).toThrow();
    });

    test("accepts status WRITTEN_OFF alongside blacklistReason update", () => {
      const parsed = UpdateCreanceSchema.parse({
        status: "WRITTEN_OFF",
        writeOffReason: "MISSING_DOCUMENTATION",
        blacklistReason: "no docs on file",
      });
      expect(parsed.blacklistReason).toBe("no docs on file");
    });
  });

  describe("ListCreancesQuerySchema atFinalStep parsing", () => {
    test("parses atFinalStep 'true' to boolean true", () => {
      const parsed = ListCreancesQuerySchema.parse({ atFinalStep: "true" });
      expect(parsed.atFinalStep).toBe(true);
    });

    test("parses atFinalStep 'false' to boolean false", () => {
      const parsed = ListCreancesQuerySchema.parse({ atFinalStep: "false" });
      expect(parsed.atFinalStep).toBe(false);
    });

    test("omits atFinalStep when not provided", () => {
      const parsed = ListCreancesQuerySchema.parse({});
      expect(parsed.atFinalStep).toBeUndefined();
    });
  });

  describe("ListCreancesQuerySchema search parsing", () => {
    test("trims surrounding whitespace from search", () => {
      const parsed = ListCreancesQuerySchema.parse({ search: "  ACC-001  " });
      expect(parsed.search).toBe("ACC-001");
    });

    test("treats empty search as undefined", () => {
      const parsed = ListCreancesQuerySchema.parse({ search: "" });
      expect(parsed.search).toBeUndefined();
    });

    test("treats whitespace-only search as undefined", () => {
      const parsed = ListCreancesQuerySchema.parse({ search: "   " });
      expect(parsed.search).toBeUndefined();
    });

    test("omits search when not provided", () => {
      const parsed = ListCreancesQuerySchema.parse({});
      expect(parsed.search).toBeUndefined();
    });
  });

  describe("minAmount preset threshold filter — shared by ListCreancesQuerySchema and ListClientsQuerySchema", () => {
    test.each(AMOUNT_FILTER_THRESHOLDS)(
      "accepts the preset threshold %i on créances",
      (threshold) => {
        const parsed = ListCreancesQuerySchema.parse({ minAmount: String(threshold) });
        expect(parsed.minAmount).toBe(threshold);
      },
    );

    test.each(AMOUNT_FILTER_THRESHOLDS)(
      "accepts the preset threshold %i on clients",
      (threshold) => {
        const parsed = ListClientsQuerySchema.parse({ minAmount: String(threshold) });
        expect(parsed.minAmount).toBe(threshold);
      },
    );

    test("rejects an arbitrary value not in the preset list on créances", () => {
      expect(() => ListCreancesQuerySchema.parse({ minAmount: "300000" })).toThrow();
    });

    test("rejects an arbitrary value not in the preset list on clients", () => {
      expect(() => ListClientsQuerySchema.parse({ minAmount: "300000" })).toThrow();
    });

    test("omits minAmount when not provided", () => {
      expect(ListCreancesQuerySchema.parse({}).minAmount).toBeUndefined();
      expect(ListClientsQuerySchema.parse({}).minAmount).toBeUndefined();
    });
  });

  describe("type filter — client type facet shared by both list endpoints", () => {
    test("ListClientsQuerySchema accepts INDIVIDUAL and ORGANIZATION", () => {
      expect(ListClientsQuerySchema.parse({ type: "INDIVIDUAL" }).type).toBe("INDIVIDUAL");
      expect(ListClientsQuerySchema.parse({ type: "ORGANIZATION" }).type).toBe("ORGANIZATION");
    });

    test("ListClientsQuerySchema rejects an invalid type", () => {
      expect(() => ListClientsQuerySchema.parse({ type: "BOGUS" })).toThrow();
    });
  });

  describe("ListClientsQuerySchema search parsing", () => {
    test("trims surrounding whitespace from search", () => {
      const parsed = ListClientsQuerySchema.parse({ search: "  Techno  " });
      expect(parsed.search).toBe("Techno");
    });

    test("treats empty search as undefined", () => {
      const parsed = ListClientsQuerySchema.parse({ search: "" });
      expect(parsed.search).toBeUndefined();
    });

    test("treats whitespace-only search as undefined", () => {
      const parsed = ListClientsQuerySchema.parse({ search: "   " });
      expect(parsed.search).toBeUndefined();
    });

    test("omits search when not provided", () => {
      const parsed = ListClientsQuerySchema.parse({});
      expect(parsed.search).toBeUndefined();
    });
  });
});
