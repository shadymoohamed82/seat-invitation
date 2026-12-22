/**
 * Card5 Lane5: approval card must never say "Done. The change was
 * made." when the approved handler failed (runtime returns 200 with
 * status "failed"), and a refused decide (expired/already decided,
 * 409) must refresh the list instead of leaving a stale card whose
 * only button errors forever. Trust/clarity, no new feature;
 * approval stays a human tap, nothing auto-sent.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { approvalDecisionOutcome } from
  "@/app/agent/approvals/agent-panel-view";

const panel = readFileSync(
  join(process.cwd(), "src/app/agent/approvals/ApprovalsPanel.tsx"),
  "utf8",
);

describe("approval decision outcome is honest", () => {
  it("approve only reads done when the task succeeded", () => {
    expect(approvalDecisionOutcome("approve", "succeeded")).toBe("done");
    expect(approvalDecisionOutcome("approve", "failed")).toBe("error");
    expect(approvalDecisionOutcome("approve", "expired")).toBe("error");
    expect(approvalDecisionOutcome("approve", undefined)).toBe("error");
  });
  it("reject only reads rejected when the task was rejected", () => {
    expect(approvalDecisionOutcome("reject", "rejected"))
      .toBe("rejected");
    expect(approvalDecisionOutcome("reject", "expired")).toBe("error");
  });
  it("panel judges the returned status and refreshes on refusal", () => {
    expect(panel).toContain("approvalDecisionOutcome");
    // No unconditional done notice on any 2xx.
    expect(panel).not.toMatch(
      /setNotice\(decision === "approve"\s*\n?\s*\? dict\.agentApprovalsDone/,
    );
    // Refused decide reloads the list (stale/expired card clears),
    // then re-raises the error load() would have cleared.
    expect(panel).toMatch(
      /if \(!res\.ok\) \{ await load\(\); setError\(true\); return; \}/,
    );
  });
});
