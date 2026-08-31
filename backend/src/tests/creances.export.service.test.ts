import { vi } from "vitest";
import { PassThrough } from "node:stream";
import { UserRole } from "../entities/User.js";
import { CreancesExportService } from "../modules/creances/creances.export.service.js";

vi.mock("../modules/creances/creances.service.js", () => ({
  CreancesService: {
    list: vi.fn(),
  },
}));

import { CreancesService } from "../modules/creances/creances.service.js";

const adminUser = {
  userId: "90000000-0000-0000-0000-000000000001",
  username: "adminuser",
  role: UserRole.ADMIN,
};

describe("CreancesExportService — search passthrough", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("export applies the search filter by passing it to CreancesService.list", async () => {
    vi.mocked(CreancesService.list).mockResolvedValue({
      items: [],
      page: 1,
      limit: 500,
      total: 0,
    });

    const stream = new PassThrough();
    const search = "ACC-001";
    await CreancesExportService.exportCreances(adminUser, { search, format: "csv" }, stream);

    expect(CreancesService.list).toHaveBeenCalledWith(
      adminUser,
      expect.objectContaining({ search }),
    );
  });

  // P0-2 regression: export must pass BOTH search and atFinalStep to
  // CreancesService.list so the combined filter is applied (the fix in
  // CreancesService.list routes atFinalStep before search).
  test("export passes both search and atFinalStep to CreancesService.list", async () => {
    vi.mocked(CreancesService.list).mockResolvedValue({
      items: [],
      page: 1,
      limit: 500,
      total: 0,
    });

    const stream = new PassThrough();
    await CreancesExportService.exportCreances(
      adminUser,
      { search: "CUST001", atFinalStep: true, format: "csv" },
      stream,
    );

    expect(CreancesService.list).toHaveBeenCalledWith(
      adminUser,
      expect.objectContaining({ search: "CUST001", atFinalStep: true }),
    );
  });
});
