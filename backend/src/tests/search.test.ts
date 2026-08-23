import {
  buildClientSearchPredicate,
  buildCreanceSearchPredicate,
  escapeLikePattern,
} from "../utils/search.js";

describe("Search predicate helpers", () => {
  describe("escapeLikePattern", () => {
    test("escapes LIKE wildcards with the default escape character", () => {
      expect(escapeLikePattern("ACC_001")).toBe("ACC!_001");
      expect(escapeLikePattern("100%")).toBe("100!%");
    });

    test("escapes the escape character itself", () => {
      expect(escapeLikePattern("A!B")).toBe("A!!B");
    });

    test("leaves plain text unchanged", () => {
      expect(escapeLikePattern("technologie")).toBe("technologie");
    });
  });

  describe("buildClientSearchPredicate", () => {
    test("produces a predicate covering all listed client fields", () => {
      const [predicate, params] = buildClientSearchPredicate("Techno");

      expect(predicate).toContain("client.organizationName");
      expect(predicate).toContain("client.lastName");
      expect(predicate).toContain("client.firstName");
      expect(predicate).toContain("client.nameField1");
      expect(predicate).toContain("client.nameField2");
      expect(predicate).toContain("client.registryNumber");
      expect(predicate).toContain("UPPER");
      expect(predicate).toContain("LIKE");
      expect(predicate).toContain("ESCAPE '!'");
      expect(predicate.startsWith("(")).toBe(true);
      expect(predicate.endsWith(")")).toBe(true);
      expect(params).toEqual({ search: "%Techno%" });
    });

    test("escapes wildcard characters in the search term", () => {
      const [, params] = buildClientSearchPredicate("A_100%");
      expect(params.search).toBe("%A!_100!%%");
    });
  });

  describe("buildCreanceSearchPredicate", () => {
    test("produces a predicate covering custcode, reference, and client fields", () => {
      const [predicate, params] = buildCreanceSearchPredicate("ACC-001");

      expect(predicate).toContain("account.custcode");
      expect(predicate).toContain("creance.reference");
      expect(predicate).toContain("client.organizationName");
      expect(predicate).toContain("client.lastName");
      expect(predicate).toContain("client.firstName");
      expect(predicate).toContain("client.nameField1");
      expect(predicate).toContain("client.nameField2");
      expect(predicate).toContain("client.registryNumber");
      expect(predicate).toContain("UPPER");
      expect(predicate).toContain("LIKE");
      expect(predicate).toContain("ESCAPE '!'");
      expect(params).toEqual({ search: "%ACC-001%" });
    });
  });
});
