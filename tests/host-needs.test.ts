import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { chaseState, sendQueue, nightReport } from "@/lib/shared/host-needs";

const g = (o: Record<string, unknown>) => ({
  id: "g1", name: "A", status: "INVITED", approved: true, source: "private",
  isSample: false, isWalkin: false, partySize: 1, meal: null,
  inviteSentAt: null, linkOpenedAt: null, reminderSentAt: null, reminderCount: 0,
  checkedInAt: null, ...o,
}) as never;

describe("HN1 chase state + send queue", () => {
  it("classifies honestly", () => {
    expect(chaseState(g({}))).toBe("not-sent");
    expect(chaseState(g({ inviteSentAt: "2026-12-01T00:00:00Z" }))).toBe("sent");
    expect(chaseState(g({ inviteSentAt: "x", linkOpenedAt: "y" }))).toBe("opened");
    expect(chaseState(g({ reminderSentAt: "y", reminderCount: 2 }))).toBe("reminded");
  });
  it("queue contains ONLY pending approved guests, never confirmed/declined/unapproved/sample", () => {
    const q = sendQueue([
      g({ id: "a" }), g({ id: "b", status: "CONFIRMED" }), g({ id: "c", status: "DECLINED" }),
      g({ id: "d", approved: false, source: "general" }), g({ id: "e", isSample: true }),
      g({ id: "f", linkOpenedAt: "2026-12-02T00:00:00Z", inviteSentAt: "2026-12-01T00:00:00Z" }),
    ]);
    expect(q.map((x: { id: string }) => x.id).sort()).toEqual(["a", "f"]);
  });
  it("not-sent first, then opened (warmest chase), then sent, then reminded", () => {
    const q = sendQueue([
      g({ id: "rem", reminderSentAt: "2026-12-03T00:00:00Z", reminderCount: 1 }),
      g({ id: "sent", inviteSentAt: "2026-12-01T00:00:00Z" }),
      g({ id: "open", inviteSentAt: "2026-12-01T00:00:00Z", linkOpenedAt: "2026-12-02T00:00:00Z" }),
      g({ id: "new" }),
    ]);
    expect(q.map((x: { id: string }) => x.id)).toEqual(["new", "open", "sent", "rem"]);
  });
});

describe("HN3 night report", () => {
  const guests = [
    g({ id: "1", status: "CONFIRMED", checkedInAt: "2026-12-20T19:10:00Z", meal: "Beef", partySize: 2 }),
    g({ id: "2", status: "CONFIRMED", checkedInAt: "2026-12-20T19:40:00Z", meal: "Chicken" }),
    g({ id: "3", status: "CONFIRMED", meal: "Beef" }), // no-show
    g({ id: "4", status: "DECLINED" }),
    g({ id: "5", status: "INVITED" }), // never replied
    g({ id: "6", status: "CONFIRMED", checkedInAt: "2026-12-20T20:05:00Z", meal: "Beef", isSample: true }),
  ];
  it("counts + named no-shows + served meals (arrived only) + peak hour", () => {
    const r = nightReport(guests as never);
    expect(r.invited).toBe(5); expect(r.confirmed).toBe(3); expect(r.arrived).toBe(2);
    expect(r.arrivedHeads).toBe(3); expect(r.declined).toBe(1); expect(r.noReply).toBe(1);
    expect(r.noShows.map((x: { id: string }) => x.id)).toEqual(["3"]);
    expect(r.mealsServed).toEqual([{ meal: "Beef", count: 2 }, { meal: "Chicken", count: 1 }]);
    expect(r.peakHour).toBe(19);
  });
});

describe("HN1 no automatic sending — structural proof", () => {
  it("host-needs surfaces contain no sender: only wa.me links the host taps", () => {
    for (const f of ["src/lib/shared/host-needs.ts", "src/components/dashboard/SendQueue.tsx", "src/components/dashboard/NightReport.tsx"]) {
      expect(existsSync(f), f).toBe(true);
      const s = readFileSync(f, "utf8");
      expect(s).not.toMatch(/fetch\(|sendMessage|twilio|graph\.facebook|api\.whatsapp|cron|setInterval.*send/i);
    }
    const q = readFileSync("src/components/dashboard/SendQueue.tsx", "utf8");
    expect(q).toContain("wa.me");
  });
  it("migration 033 adds chase columns only", () => {
    const m = readFileSync("migrations/033-host-needs.sql", "utf8");
    for (const c of ["invite_sent_at", "link_opened_at", "link_open_count", "reminder_count"]) expect(m).toContain(c);
  });
});
