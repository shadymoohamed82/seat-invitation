/**
 * UX-C — event sections connected: one journey, persona-true.
 * The dashboard sections existed; nothing connected them into
 * add guests → share invitation → replies → (seat) → (door),
 * and a fresh event read "all calm" with no next step. These
 * pins hold the readiness leaf + group purpose lines + the
 * guests-page connection line. Opted-out capabilities never
 * appear as steps (confirmation-only wedding: no hall/door nag).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { eventReadiness, type ReadinessGuest } from "@/components/dashboard/eventReadiness";
import { DASHBOARD_GROUPS } from "@/components/dashboard/dashboardGroups";

const read = (p: string) => readFileSync(p, "utf8");
const g = (over: Partial<ReadinessGuest> = {}): ReadinessGuest => ({
  status: "INVITED", isSample: false, approved: true, source: "private",
  inviteSentAt: null, linkOpenedAt: null, mode: "choose", seats: [],
  checkedInAt: null, ...over,
});
const base = {
  linkMode: "general" as const, generalLinkOpens: 0, hasSeating: false,
  simpleConfirmation: true, phase: "before" as const, isDemo: false,
  seatRequests: 0, guests: [] as ReadinessGuest[],
};

describe("readiness journey — persona-true steps", () => {
  it("confirmation-only wedding: only share + replies, never hall/door/guests nag", () => {
    const r = eventReadiness(base)!;
    expect(r.steps.map((s) => s.id)).toEqual(["share", "replies"]);
    expect(r.nextId).toBe("share");
    expect(r.allDone).toBe(false);
  });

  it("private-link event starts at add guests (fresh event is not 'all calm')", () => {
    const r = eventReadiness({ ...base, linkMode: "private", simpleConfirmation: false })!;
    expect(r.steps.map((s) => s.id)).toEqual(["guests", "share", "replies", "door"]);
    expect(r.nextId).toBe("guests");
  });

  it("share is done only on a real signal (sent / opened / reply / general opens)", () => {
    const sent = eventReadiness({ ...base, guests: [g({ inviteSentAt: "2026-12-01" })] })!;
    expect(sent.steps.find((s) => s.id === "share")!.state).toBe("done");
    expect(sent.nextId).toBe("replies");
    const opened = eventReadiness({ ...base, generalLinkOpens: 3 })!;
    expect(opened.steps[0].state).toBe("done");
    const replied = eventReadiness({ ...base, guests: [g({ status: "CONFIRMED", source: "general" })] })!;
    expect(replied.steps[0].state).toBe("done");
  });

  it("replies counts only real approved guests still to reply; samples never count", () => {
    const r = eventReadiness({
      ...base, generalLinkOpens: 1,
      guests: [
        g({ status: "CONFIRMED" }), g(), g(),
        g({ isSample: true }), g({ approved: false }),
      ],
    })!;
    const replies = r.steps.find((s) => s.id === "replies")!;
    expect(replies.count).toBe(2);
    expect(replies.state).toBe("next");
  });

  it("all replied + shared = ready for a simple wedding", () => {
    const r = eventReadiness({
      ...base, guests: [g({ status: "CONFIRMED", source: "general" }), g({ status: "DECLINED", source: "general" })],
    })!;
    expect(r.allDone).toBe(true);
    expect(r.nextId).toBeNull();
  });

  it("seating step exists only when seating opted in; counts decisions waiting", () => {
    const r = eventReadiness({
      ...base, simpleConfirmation: false, hasSeating: true, seatRequests: 1,
      guests: [g({ status: "CONFIRMED", mode: "assigned" }), g({ status: "CONFIRMED", seats: [{}] })],
    })!;
    const seating = r.steps.find((s) => s.id === "seating")!;
    expect(seating.count).toBe(2); // 1 unseated assigned + 1 seat request
    expect(seating.state).not.toBe("done");
    const done = eventReadiness({
      ...base, simpleConfirmation: false, hasSeating: true,
      guests: [g({ status: "CONFIRMED", seats: [{}] })],
    })!;
    expect(done.steps.find((s) => s.id === "seating")!.state).toBe("done");
  });

  it("door step only when not simple; never claimed done before a real check-in", () => {
    const r = eventReadiness({ ...base, simpleConfirmation: false, generalLinkOpens: 1,
      guests: [g({ status: "CONFIRMED", source: "general" })] })!;
    expect(r.steps.find((s) => s.id === "door")!.state).toBe("next");
    expect(r.allDone).toBe(false);
    const night = eventReadiness({ ...base, simpleConfirmation: false, generalLinkOpens: 1,
      guests: [g({ status: "CONFIRMED", source: "general", checkedInAt: "2026-12-20" })] })!;
    expect(night.allDone).toBe(true);
  });

  it("hidden on demo and once the night starts (no clutter, no fake progress)", () => {
    expect(eventReadiness({ ...base, isDemo: true })).toBeNull();
    expect(eventReadiness({ ...base, phase: "during" })).toBeNull();
    expect(eventReadiness({ ...base, phase: "after" })).toBeNull();
  });

  it("exactly one next step, earlier steps done, later steps later", () => {
    const r = eventReadiness({ ...base, linkMode: "private", simpleConfirmation: false,
      hasSeating: true, guests: [g()] })!;
    expect(r.steps.filter((s) => s.state === "next")).toHaveLength(1);
    expect(r.steps[0].state).toBe("done");
  });
});

describe("sections say what they do", () => {
  it("every dashboard group carries a plain purpose line, EN/AR pure", () => {
    for (const grp of DASHBOARD_GROUPS) {
      expect(grp.purposeEn, grp.id).toMatch(/[A-Za-z]/);
      expect(grp.purposeEn, grp.id).not.toMatch(/[؀-ۿ]/);
      expect(grp.purposeAr, grp.id).toMatch(/[؀-ۿ]/);
      expect(grp.purposeAr, grp.id).not.toMatch(/[A-Za-z]/);
    }
    const group = read("src/components/dashboard/DashboardGroup.tsx");
    expect(group).toContain("purposeAr");
    expect(group).toContain("purposeEn");
  });

  it("readiness strip is mounted on the dashboard, linked to real sections", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("EventReadiness");
    const strip = read("src/components/dashboard/EventReadiness.tsx");
    for (const href of ["#dashboard-share", "#dashboard-guests", "#dashboard-seating", "#dashboard-access", "/guests"])
      expect(strip, href).toContain(href);
    // No automatic sending, no price/lock jargon on this surface.
    expect(strip).not.toMatch(/wa\.me|\bprice\b|\block\b/i);
  });

  it("guests page connects guests → invitation → replies with one next link", () => {
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).toContain("data-guests-journey");
    expect(gm).toContain("#dashboard-share");
    // The lone duplicate back paragraph is folded into the journey row.
    expect(gm.match(/dict\.backToDashboard/g)).toHaveLength(1);
  });
});
