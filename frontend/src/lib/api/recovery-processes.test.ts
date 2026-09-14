import { beforeEach, describe, expect, test, vi } from "vitest";
import { createRecoveryProcess, createRecoveryProcessVersion } from "./recovery-processes";
import { apiClient } from "./client";
import type { RecoveryProcessCreateInput } from "@/types/recovery-process";

vi.mock("./client", () => ({
  apiClient: { post: vi.fn() },
  unwrap: <T>(response: { data: { data: T } }): T => response.data.data,
}));

describe("createRecoveryProcess", () => {
  beforeEach(() => vi.clearAllMocks());

  test("posts the exact creation payload and unwraps the created process", async () => {
    const input: RecoveryProcessCreateInput = {
      name: "Standard recovery",
      description: null,
      priority: 2,
      conditions: {
        type: "group",
        operator: "AND",
        children: [{ type: "condition", field: "AMOUNT", operator: ">=", value: 100 }],
      },
      steps: [{
        stepIndex: 0,
        durationValue: 1,
        durationUnit: "DAY",
        actionType: "PLACEHOLDER",
        actionConfig: null,
      }],
    };
    const created = { id: "process-1", ...input, status: "ACTIVE", versions: [] };
    vi.mocked(apiClient.post).mockResolvedValue({ data: { success: true, data: created } });

    const result = await createRecoveryProcess(input);

    expect(apiClient.post).toHaveBeenCalledWith("/recovery-processes", input);
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    expect(result).toBe(created);
  });

  test("posts only conditions and steps to the process versions endpoint", async () => {
    const input = {
      conditions: {
        type: "group" as const,
        operator: "AND" as const,
        children: [{ type: "condition" as const, field: "AMOUNT" as const, operator: ">=" as const, value: 100 }],
      },
      steps: [{
        stepIndex: 0,
        durationValue: 1,
        durationUnit: "DAY" as const,
        actionType: "PLACEHOLDER" as const,
        actionConfig: null,
      }],
    };
    const created = { id: "version-2", recoveryProcessId: "process-1", versionNumber: 2, ...input };
    vi.mocked(apiClient.post).mockResolvedValue({ data: { success: true, data: created } });

    const result = await createRecoveryProcessVersion("process-1", input);

    expect(apiClient.post).toHaveBeenCalledWith("/recovery-processes/process-1/versions", input);
    expect(result).toBe(created);
  });
});
