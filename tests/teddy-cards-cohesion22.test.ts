/**
 * Lane5 teddy operation cards + Lane1 cohesion (2026-12-22).
 * Clear defects pinned fail-first:
 * - Venue-layout approval card hid the exact tables/seats counts
 *   the server summary carries (what-you-see-is-what-you-approve).
 * - Approvals load threw on network failure: stuck "loading",
 *   unhandled rejection; a later success never cleared the error.
 * - Expiry was frozen at load: a card stayed approvable in the UI
 *   after its expiry passed while the page sat open.
 * - Prepared room duplicated the waiting heading (zone heading +
 *   panel title) — one heading per zone.
 * Constants: no auto-send, approval stays a human tap, EN/AR pure.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentCopy } from "@/app/agent/agent-copy";
import {
  approvalIsExpired, venueCountsLine,
} from "@/app/agent/approvals/agent-panel-view";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const panel = read("src/app/agent/approvals/ApprovalsPanel.tsx");
const room = read("src/app/prepared/PreparedRoom.tsx");

describe("venue card shows exact counts", () => {
  it("formats tables/seats localized, null when unknown", () => {
    expect(venueCountsLine("en", 12, 96)).toBe("12 tables · 96 seats");
    const ar = venueCountsLine("ar", 12, 96) ?? "";
    expect(ar).toContain("طاولة");
    expect(ar).not.toMatch(/[A-Za-z]/);
    expect(venueCountsLine("en", null, 96)).toBeNull();
    expect(venueCountsLine("en", 12, null)).toBeNull();
  });
  it("panel renders the counts line for venue summaries", () => {
    expect(panel).toContain("venueCountsLine");
    expect(agentCopy.en.venueCounts).toContain("{tables}");
    expect(agentCopy.ar.venueCounts).toContain("{seats}");
    expect(agentCopy.en.venueCounts).not.toMatch(/[\u0600-\u06FF]/);
  });
});

describe("approvals load failure is honest, recovery clears it", () => {
  it("load is guarded and success clears the error", () => {
    expect(panel).toMatch(/try \{[\s\S]*?\/api\/agent\/approvals/);
    // Inventory32 split load failure from decision failure:
    // success clears the load error, then replaces the list;
    // a failed load never clears the known list.
    expect(panel).toContain("setLoadError(false);\n      setApprovals(data.approvals as PendingApproval[]);");
    // Silent-sweep guard: a malformed 200 (non-array, or items
    // without taskId/bindingHash/summary) is a load failure that
    // keeps the known list, never "nothing waiting".
    expect(panel).toContain("Array.isArray(data?.approvals)");
    expect(panel).toContain('typeof (a as PendingApproval).taskId === "string"');
    expect(panel).toContain('typeof (a as PendingApproval).bindingHash === "string"');
    expect(panel).not.toContain("setApprovals([])");
  });
});

describe("expiry judged at render, not frozen at load", () => {
  it("past expiresAt is expired even if server flag was false", () => {
    const now = Date.parse("2026-12-22T20:00:00Z");
    expect(approvalIsExpired(
      { expired: false, expiresAt: "2026-12-22T19:59:00Z" }, now,
    )).toBe(true);
    expect(approvalIsExpired(
      { expired: false, expiresAt: "2026-12-22T20:01:00Z" }, now,
    )).toBe(false);
    expect(approvalIsExpired({ expired: true, expiresAt: null }, now))
      .toBe(true);
    expect(approvalIsExpired({ expired: false, expiresAt: null }, now))
      .toBe(false);
    expect(panel).toContain("approvalIsExpired(item");
  });
});

describe("prepared room: one waiting heading", () => {
  it("room hides the panel title under its zone heading", () => {
    expect(room).toContain("hideTitle");
    expect(panel).toContain("hideTitle");
  });
});
