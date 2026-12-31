/**
 * Efficiency37 Lane B — one waiting-approval truth across every
 * organizer surface, honest home fact/readiness edges, no filter
 * dead end, destructive team/operator actions confirmed, operator
 * counts carry units. Server truth (eventStats): waiting approval
 * = approved=0 AND status IN (INVITED, CONFIRMED); a declined
 * unapproved guest waits for nobody and is counted nowhere.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { isWaitingApproval } from "@/lib/shared/host-needs";
import { guestStatusBucket, guestStatusCounts } from "@/lib/shared/guest-filter";
import { guestsSummaryCounts } from "@/components/guests/GuestsSummary";
import { homeFactLine, placeNeedCounts } from "@/components/dashboard/dashboardPlaces";
import { deriveGuestLists } from "@/components/dashboard/dashboardDerived";
import { buildExceptionInbox } from "@/lib/shared/host-calm";
import { homeReadiness } from "@/app/home/organizer-home";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const g = (over: Record<string, unknown> = {}) => ({
  name: "Guest", phone: null, group: null, meal: null,
  status: "INVITED", source: "general", approved: false,
  seats: [], partySize: 2, mode: "pick", accessRequest: null,
  isSample: false, isWalkin: false, waitlistAt: null, id: "g1",
  ...over,
}) as never;

describe("one waiting-approval predicate", () => {
  it("INVITED/CONFIRMED unapproved wait; DECLINED/ARRIVED/sample do not", () => {
    expect(isWaitingApproval(g())).toBe(true);
    expect(isWaitingApproval(g({ status: "CONFIRMED" }))).toBe(true);
    expect(isWaitingApproval(g({ status: "DECLINED" }))).toBe(false);
    expect(isWaitingApproval(g({ status: "ARRIVED" }))).toBe(false);
    expect(isWaitingApproval(g({ approved: true }))).toBe(false);
    expect(isWaitingApproval(g({ isSample: true }))).toBe(false);
  });
  it("filter bucket: declined-unapproved is declined, never needs-approval", () => {
    expect(guestStatusBucket(g({ status: "DECLINED" }))).toBe("declined");
    expect(guestStatusBucket(g({ status: "CONFIRMED" }))).toBe("needs-approval");
    const counts = guestStatusCounts([g({ status: "DECLINED" }), g({ status: "CONFIRMED" })]);
    expect(counts["needs-approval"]).toBe(1);
    expect(counts.declined).toBe(1);
  });
  it("guests summary: declined-unapproved waits for nobody", () => {
    const c = guestsSummaryCounts([
      g({ status: "DECLINED", partySize: 3 }),
      g({ status: "CONFIRMED", partySize: 2 }),
    ]);
    expect(c.waitingApproval).toBe(2);
  });
  it("room badge + derived count + exception inbox see CONFIRMED waiting", () => {
    const guests = [g({ status: "CONFIRMED" }), g({ status: "DECLINED", id: "g2" })];
    expect(placeNeedCounts({ guests, seatRequests: 0, hasSeating: false }).guests).toBe(1);
    expect(deriveGuestLists(guests as never).waitingApprovalCount).toBe(1);
    const inbox = buildExceptionInbox(guests as never, { seatRequests: 0, phase: "before" });
    expect(inbox.find((i) => i.kind === "unapproved")?.count).toBe(2); // people: party of 2
  });
  it("guest row approve button only for waiting guests", () => {
    const src = read("src/components/guests/GuestListSection.tsx");
    expect(src).toContain("isWaitingApproval(g)");
    expect(src).not.toContain('g.source === "general" && !g.approved');
  });
});

describe("home fact line reconciles, no zero wall", () => {
  const base = { invited: 10, confirmed: 4, pending: 3, declined: 3, arrived: 0, pendingApproval: 0 };
  it("declined named with unit so parts sum to invited", () => {
    expect(homeFactLine(base, en)).toContain("3 people can't come");
    expect(homeFactLine(base, ar)).not.toMatch(/[A-Za-z]/);
    expect(homeFactLine(base, ar)).toContain("3");
  });
  it("only pending approval: no 0/0 wall", () => {
    const line = homeFactLine({ invited: 0, confirmed: 0, pending: 0, declined: 0, arrived: 0, pendingApproval: 5 }, en);
    expect(line).not.toContain("0 people");
  });
  it("all declined: says so, not 0 confirmed / 0 awaiting", () => {
    const line = homeFactLine({ invited: 6, confirmed: 0, pending: 0, declined: 6, arrived: 0, pendingApproval: 0 }, en);
    expect(line).toContain("6 people can't come");
    expect(line).not.toContain("0 people");
  });
});

describe("home readiness from real counts", () => {
  it("pending approval only is waiting, not add-guests", () => {
    expect(homeReadiness({ invited: 0, confirmed: 0, arrived: 0, pending: 0, declined: 0, pendingApproval: 4 })).toBe("waiting");
  });
  it("all declined is add-guests, not invitations-out waiting", () => {
    expect(homeReadiness({ invited: 6, confirmed: 0, arrived: 0, pending: 0, declined: 6, pendingApproval: 0 })).toBe("add-guests");
  });
  it("confirmed still taking-shape; pending still waiting", () => {
    expect(homeReadiness({ invited: 6, confirmed: 2, arrived: 0, pending: 4, declined: 0, pendingApproval: 0 })).toBe("taking-shape");
    expect(homeReadiness({ invited: 6, confirmed: 0, arrived: 0, pending: 6, declined: 0, pendingApproval: 0 })).toBe("waiting");
  });
});

describe("no dead ends / destructive confirms / units", () => {
  it("home client-label filter empty state carries clear way out", () => {
    const src = read("src/app/home/HomeDivision.tsx");
    expect(src).toMatch(/searching = query\.trim\(\)\.length > 0 \|\| labelFilter !== null/);
  });
  it("team remove/leave is two-tap armed and 44px", () => {
    const src = read("src/app/team/TeamPanel.tsx");
    expect(src).toContain("removeArmed");
    expect(src).toMatch(/min-h-11[^"]*underline|underline[^"]*min-h-11/);
  });
  it("prepared waiting has one empty voice", () => {
    expect(read("src/app/prepared/PreparedRoom.tsx")).toContain("automationOn && !agentOn");
  });
  it("operator refund/revoke armed; search counts carry units", () => {
    const src = read("src/app/operator/OperatorClient.tsx");
    expect(src).toContain("armedAction");
    expect(src).not.toContain("{a.passCount} / {a.eventCount}");
    expect(src).toMatch(/passes|تصاريح/);
  });
});
