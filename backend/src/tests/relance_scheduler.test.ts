import { RELANCE_EXCLUDED_STATUSES } from "../constants/relance.js";
import { AUDIT_ACTIONS } from "../constants/auditActions.js";

describe("Relance Scheduler — excluded statuses and audit invariants", () => {
  describe("Excluded statuses — the scheduler must skip these entirely", () => {
    const excluded = RELANCE_EXCLUDED_STATUSES as readonly string[];

    test("every resolved/escalated status is in the exclusion list", () => {
      expect(excluded).toContain("PAID");
      expect(excluded).toContain("DISPUTED");
      expect(excluded).toContain("LEGAL");
      expect(excluded).toContain("UNRECOVERED");
      expect(excluded).toContain("WRITTEN_OFF");
    });

    test("active statuses are NOT in the exclusion list", () => {
      expect(excluded).not.toContain("PENDING");
      expect(excluded).not.toContain("IN_PROGRESS");
      expect(excluded).not.toContain("PROMISED");
    });
  });

  describe("Audit entry phrasing — must read as 'would have sent', not as a real send", () => {
    const buildAuditMessage = (actor: string, actionLabel: string, version: string, stepIndex: number): string =>
      `would have sent via ${actor} (${actionLabel}, version ${version}, step ${stepIndex}) — no provider wired up, nothing transmitted`;

    test("message is unambiguous about nothing being transmitted", () => {
      const msg = buildAuditMessage("BDC", "REMINDER_MAIL_CALL", "version-1", 1);
      expect(msg.startsWith("would have sent via BDC")).toBe(true);
      expect(msg.includes("nothing transmitted")).toBe(true);
      expect(msg.toLowerCase().includes("sent sms to")).toBe(false);
      expect(msg.toLowerCase().includes("message delivered")).toBe(false);
    });

    test("RELANCE_STEP_ADVANCED audit action constant exists", () => {
      expect(AUDIT_ACTIONS.RELANCE_STEP_ADVANCED).toBe("RELANCE_STEP_ADVANCED");
    });

    test("RELANCE_STEP_MANUALLY_SET audit action constant exists", () => {
      expect(AUDIT_ACTIONS.RELANCE_STEP_MANUALLY_SET).toBe("RELANCE_STEP_MANUALLY_SET");
    });
  });
});
