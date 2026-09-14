import { describe, expect, test, vi } from "vitest";
import { RecoveryActionType } from "../constants/recoveryProcess.js";
import { Creance } from "../entities/Creance.js";
import { createRecoveryStepExecutor, RecoveryStepExecutor } from "../modules/recovery-processes/recovery-step-executor.js";

const baseStep = {
  id: "step-1",
  stepIndex: 0,
  durationValue: 1,
  durationUnit: "DAY",
  actionType: RecoveryActionType.PLACEHOLDER,
  actionConfig: null,
};

const baseCreance = Object.assign(new Creance(), {
  id: "creance-1",
  account: {
    phone: "+213555000000",
    client: { email: "customer@example.test" },
  },
});

const context = (step = baseStep) => ({
  creance: baseCreance,
  step,
  versionId: "ver-1",
  now: new Date(),
  idempotencyKey: "creance-1:ver-1:step-1:2026-01-01",
});

describe("RecoveryStepExecutor", () => {
  test("placeholder action preserves deterministic would-have-sent behavior", async () => {
    const result = await RecoveryStepExecutor.execute(context());
    expect(result.success).toBe(true);
    expect(result.allowAdvance).toBe(true);
    expect(result.actionLabel).toBe("PLACEHOLDER");
    expect(result.actor).toBe("BDC");
    expect(result.message).toContain("would have sent");
    expect(result.message).toContain("nothing transmitted");
  });

  test("reads legacy action label and actor from placeholder config", async () => {
    const result = await RecoveryStepExecutor.execute(context({
      ...baseStep,
      actionConfig: JSON.stringify({ legacyActionLabel: "REMINDER_SMS", legacyActor: "ANEP" }),
    }));
    expect(result.actionLabel).toBe("REMINDER_SMS");
    expect(result.actor).toBe("ANEP");
  });

  test("SMS sends validated config to its provider and preserves the external reference", async () => {
    const sms = { send: vi.fn().mockResolvedValue({ success: true, externalReference: "sms-123" }) };
    const executor = createRecoveryStepExecutor({ sms, email: { send: vi.fn() }, call: { call: vi.fn() } });
    const result = await executor.execute(context({
      ...baseStep,
      actionType: RecoveryActionType.SMS,
      actionConfig: JSON.stringify({ message: "Payment reminder" }),
    }));
    expect(sms.send).toHaveBeenCalledWith({
      to: "+213555000000",
      message: "Payment reminder",
      idempotencyKey: "creance-1:ver-1:step-1:2026-01-01",
    });
    expect(result).toMatchObject({ success: true, allowAdvance: true, externalReference: "sms-123" });
  });

  test("SMS provider failure fails closed", async () => {
    const executor = createRecoveryStepExecutor({
      sms: { send: vi.fn().mockResolvedValue({ success: false, message: "rejected" }) },
      email: { send: vi.fn() },
      call: { call: vi.fn() },
    });
    const result = await executor.execute(context({
      ...baseStep,
      actionType: RecoveryActionType.SMS,
      actionConfig: JSON.stringify({ message: "Payment reminder" }),
    }));
    expect(result).toMatchObject({ success: false, allowAdvance: false, message: "rejected" });
  });

  test("EMAIL sends validated config to its provider", async () => {
    const email = { send: vi.fn().mockResolvedValue({ success: true, externalReference: "email-123" }) };
    const executor = createRecoveryStepExecutor({ sms: { send: vi.fn() }, email, call: { call: vi.fn() } });
    const result = await executor.execute(context({
      ...baseStep,
      actionType: RecoveryActionType.EMAIL,
      actionConfig: JSON.stringify({ subject: "Payment reminder", body: "Please review your balance" }),
    }));
    expect(email.send).toHaveBeenCalledWith({
      to: "customer@example.test",
      subject: "Payment reminder",
      body: "Please review your balance",
      idempotencyKey: "creance-1:ver-1:step-1:2026-01-01",
    });
    expect(result).toMatchObject({ success: true, allowAdvance: true, externalReference: "email-123" });
  });

  test("EMAIL provider failure fails closed", async () => {
    const executor = createRecoveryStepExecutor({
      sms: { send: vi.fn() },
      email: { send: vi.fn().mockRejectedValue(new Error("unavailable")) },
      call: { call: vi.fn() },
    });
    const result = await executor.execute(context({
      ...baseStep,
      actionType: RecoveryActionType.EMAIL,
      actionConfig: JSON.stringify({ subject: "Payment reminder", body: "Please review your balance" }),
    }));
    expect(result).toMatchObject({ success: false, allowAdvance: false, message: "unavailable" });
  });

  test.each([
    [RecoveryActionType.SMS, { message: "Reminder" }],
    [RecoveryActionType.EMAIL, { subject: "Reminder", body: "Payment due" }],
    [RecoveryActionType.REMINDER_CALL, { purpose: "Payment reminder" }],
  ])("default %s provider performs no delivery and fails closed", async (actionType, actionConfig) => {
    const result = await RecoveryStepExecutor.execute(context({
      ...baseStep,
      actionType,
      actionConfig: JSON.stringify(actionConfig),
    }));
    expect(result).toMatchObject({ success: false, allowAdvance: false });
    expect(result.externalReference).toBeUndefined();
  });

  test("REMINDER_CALL prepares a provider request and defaults to fail closed", async () => {
    const call = { call: vi.fn().mockResolvedValue({ success: false, message: "not configured" }) };
    const executor = createRecoveryStepExecutor({
      sms: { send: vi.fn() },
      email: { send: vi.fn() },
      call,
    });
    const result = await executor.execute(context({
      ...baseStep,
      actionType: RecoveryActionType.REMINDER_CALL,
      actionConfig: JSON.stringify({ purpose: "REMINDER_MAIL_CALL" }),
    }));
    expect(call.call).toHaveBeenCalledWith({
      to: "+213555000000",
      purpose: "REMINDER_MAIL_CALL",
      idempotencyKey: "creance-1:ver-1:step-1:2026-01-01",
    });
    expect(result).toMatchObject({ success: false, allowAdvance: false });
  });

  test("unknown action types fail closed", async () => {
    const result = await RecoveryStepExecutor.execute(context({
      ...baseStep,
      actionType: "UNKNOWN" as RecoveryActionType,
    }));
    expect(result.success).toBe(false);
    expect(result.allowAdvance).toBe(false);
  });
});
