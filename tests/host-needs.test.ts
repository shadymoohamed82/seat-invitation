import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { chaseState, sendQueue, nightReport } from "@/lib/shared/host-needs";

const g = (o: Record<string, unknown>) => ({
  id: "g1", name: "A", status: "INVITED", approved: true, source: "private",
  isSample: false, isWalkin: false, partySize: 1, meal: null,
  inviteSentAt: null, linkOpenedAt: null, reminderSentAt: null, reminderCount: 0,
  checkedInAt: null, seats: [], accessRequest: null, mode: "choose", ...o,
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

import { awaitingReply, queueEmptyReason } from "@/lib/shared/host-needs";
import { deriveGuestLists } from "@/components/dashboard/dashboardDerived";
import { placeNeedCounts } from "@/components/dashboard/dashboardPlaces";
import { buildExceptionInbox } from "@/lib/shared/host-calm";
import { buildProducerCards } from "@/lib/shared/night-producer";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

describe("send-queue honesty — one awaiting truth (2026-12-14 live contradiction)", () => {
  // The live demo shape: 8 confirmed samples + 4 INVITED samples.
  const demo = [
    ...Array.from({ length: 8 }, (_, i) => g({ id: `c${i}`, status: "CONFIRMED", isSample: true })),
    ...Array.from({ length: 4 }, (_, i) => g({ id: `s${i}`, isSample: true })),
  ];
  it("demo: queue 0 is explained as samples-only, never 'everyone has replied'", () => {
    const a = awaitingReply(demo as never);
    expect(a.chaseable).toEqual([]);
    expect(a.sampleAwaiting).toHaveLength(4);
    expect(a.waitingApproval).toEqual([]);
    expect(queueEmptyReason({ totalGuests: demo.length, queue: 0, filtered: 0, sampleAwaiting: 4, waitingApproval: 0 })).toBe("samples-only");
  });
  it("demo: needs-you surfaces agree — no badge, no inbox nag, no producer chase for samples", () => {
    expect(deriveGuestLists(demo as never).nonResponders).toEqual([]);
    expect(placeNeedCounts({ guests: demo as never, seatRequests: 0, hasSeating: true }).guests).toBe(0);
    expect(buildExceptionInbox(demo as never, { seatRequests: 0, phase: "before" })).toEqual([]);
    const cards = buildProducerCards({ phase: "before", daysToGo: 3, minutesSinceStart: null, guests: demo as never, seatRequests: 0, cateringDiffRows: 0, cateringCoversDelta: 0, now: new Date() });
    expect(cards.filter((c) => c.kind === "chase")).toEqual([]);
  });
  it("mixed: every INVITED guest lands in exactly one bucket; only real approved are chaseable", () => {
    const guests = [
      g({ id: "real" }), g({ id: "sample", isSample: true }),
      g({ id: "unapproved", approved: false, source: "general" }),
      g({ id: "confirmed", status: "CONFIRMED" }), g({ id: "declined", status: "DECLINED" }),
    ];
    const a = awaitingReply(guests as never);
    expect(a.chaseable.map((x) => (x as { id: string }).id)).toEqual(["real"]);
    expect(a.sampleAwaiting.map((x) => (x as { id: string }).id)).toEqual(["sample"]);
    expect(a.waitingApproval.map((x) => (x as { id: string }).id)).toEqual(["unapproved"]);
    expect(a.chaseable.length + a.sampleAwaiting.length + a.waitingApproval.length)
      .toBe(guests.filter((x: { status: string }) => x.status === "INVITED").length);
    // Design40 S1: the badge counts actionable only — waiting
    // approval badges, a chaseable non-responder does not (fact
    // line + Guests chase own it), the sample never does.
    expect(placeNeedCounts({ guests: guests as never, seatRequests: 0, hasSeating: true }).guests).toBe(1);
    const inbox = buildExceptionInbox(guests as never, { seatRequests: 0, phase: "before" });
    expect(inbox.find((i) => i.kind === "non-responder")?.guestIds).toEqual(["real"]);
    expect(inbox.find((i) => i.kind === "unapproved")?.guestIds).toEqual(["unapproved"]);
  });
  it("empty reasons: filter-empty and all-replied and no-guests are distinct honest states", () => {
    expect(queueEmptyReason({ totalGuests: 5, queue: 2, filtered: 0, sampleAwaiting: 0, waitingApproval: 0 })).toBe("filter-empty");
    expect(queueEmptyReason({ totalGuests: 5, queue: 0, filtered: 0, sampleAwaiting: 0, waitingApproval: 0 })).toBe("all-replied");
    expect(queueEmptyReason({ totalGuests: 0, queue: 0, filtered: 0, sampleAwaiting: 0, waitingApproval: 0 })).toBe("no-guests");
    expect(queueEmptyReason({ totalGuests: 5, queue: 1, filtered: 1, sampleAwaiting: 0, waitingApproval: 0 })).toBeNull();
  });
  it("honest copy exists EN+AR with the count placeholder, AR free of Latin words", () => {
    for (const dict of [en, ar]) {
      expect(dict.hnQueueSamplesOnly).toContain("{n}");
      expect(dict.hnQueueSamplesNote).toContain("{n}");
      expect(dict.hnQueueFilterEmpty.length).toBeGreaterThan(0);
    }
    expect(ar.hnQueueSamplesOnly.replace("{n}", "")).not.toMatch(/[A-Za-z]/);
    expect(ar.hnQueueSamplesNote.replace("{n}", "")).not.toMatch(/[A-Za-z]/);
    expect(ar.hnQueueFilterEmpty).not.toMatch(/[A-Za-z]/);
  });
});
