/**
 * Shape S5 — Today home (plan §1.4/§4.2/§6 S5). Checks before code:
 * what-needs-you + tonight/next + prepared-waiting, one next step
 * first screen; catalogue/halls/templates leave home for their
 * rooms (spine anchors keep working below occasions); signed-out
 * stops being a second landing; counts reconciled by hand.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deriveToday } from "@/app/home/today-model";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import type { HomeEvent, HomeNeed } from "@/app/home/organizer-home";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const page = read("src/app/home/page.tsx");

const ev = (id: string, state: HomeEvent["state"], counts: HomeEvent["counts"]): HomeEvent => ({
  id, eventType: "wedding", clientLabel: null, name: `Event ${id}`,
  date: "2026-12-20T19:00:00.000Z", venueName: null, venueId: null, state, counts,
});
const need = (kind: HomeNeed["kind"], count?: number): HomeNeed => ({
  kind, eventId: "a", eventName: "Event a", count,
  date: kind === "deadline" ? "2026-12-21T00:00:00.000Z" : undefined,
});

describe("today model: one next step, priority order", () => {
  const tonight = ev("a", "tonight", { invited: 12, confirmed: 8, arrived: 0 });
  const later = ev("b", "upcoming", { invited: 5, confirmed: 0, arrived: 0 });

  it("tonight is the distinct element; soonest otherwise; none when empty", () => {
    expect(deriveToday({ upcoming: [later, tonight], needs: [], prepared: null }).next?.id).toBe("a");
    expect(deriveToday({ upcoming: [later], needs: [], prepared: null }).next?.id).toBe("b");
    expect(deriveToday({ upcoming: [], needs: [], prepared: null }).next).toBeNull();
    expect(deriveToday({ upcoming: [], needs: [], prepared: null }).step.kind).toBe("create");
  });

  it("approvals > prepared > non-responders > deadline > readiness", () => {
    const prepared = { waitingApproval: 1, openInbox: 2, agentApprovals: 0 };
    const all = [need("deadline"), need("nonResponders", 4), need("approvals", 3)];
    expect(deriveToday({ upcoming: [tonight], needs: all, prepared }).step.kind).toBe("approvals");
    expect(deriveToday({ upcoming: [tonight], needs: all.slice(0, 2), prepared }).step.kind).toBe("prepared");
    expect(deriveToday({ upcoming: [tonight], needs: all.slice(0, 2), prepared: null }).step.kind).toBe("nonResponders");
    expect(deriveToday({ upcoming: [tonight], needs: [need("deadline")], prepared: null }).step.kind).toBe("deadline");
    expect(deriveToday({ upcoming: [tonight], needs: [], prepared: null }).step.kind).toBe("open-next");
  });

  it("counts reconciled by hand: deadline is never people", () => {
    const t = deriveToday({
      upcoming: [tonight],
      needs: [need("approvals", 3), need("nonResponders", 4), need("deadline")],
      prepared: { waitingApproval: 1, openInbox: 2, agentApprovals: 2 },
    });
    expect(t.needsPeople).toBe(7); // 3 + 4, deadline excluded
    expect(t.needsItems).toBe(3);
    expect(t.preparedWaiting).toBe(5); // 1 + 2 + 2
    expect(t.next?.counts!.confirmed).toBeLessThanOrEqual(t.next!.counts!.invited);
  });

  it("prepared zero/disabled/unknown is absent, never a ghost zero", () => {
    const zero = { waitingApproval: 0, openInbox: 0, agentApprovals: 0 };
    expect(deriveToday({ upcoming: [tonight], needs: [], prepared: zero }).preparedWaiting).toBeNull();
    expect(deriveToday({ upcoming: [tonight], needs: [], prepared: null }).preparedWaiting).toBeNull();
  });
});

describe("today copy purity (dictionary keys)", () => {
  it("EN has no Arabic, AR has no Latin words", () => {
    const todayKeys = Object.keys(en).filter((k) => k.startsWith("today")) as (keyof typeof en)[];
    expect(todayKeys.length).toBeGreaterThan(8);
    for (const k of todayKeys) expect(en[k]).not.toMatch(/[؀-ۿ]/);
    for (const k of todayKeys) expect(ar[k].replace(/\{\w+\}/g, "")).not.toMatch(/[A-Za-z]{2,}/);
  });
});

describe("page shape: Today first, rooms below, catalogue gone", () => {
  const signedIn = page.slice(page.indexOf("async function SignedInHome"));
  it("hero + needs render before occasions, business and rooms", () => {
    const at = (s: string) => signedIn.indexOf(s);
    expect(at("<TodayHero")).toBeGreaterThan(-1);
    expect(at("<TodayHero")).toBeLessThan(at("<HomeNeedsYou"));
    expect(at("<HomeNeedsYou")).toBeLessThan(at('id="events"'));
    expect(at('id="events"')).toBeLessThan(at("dict.homeBusinessNavLabel"));
    expect(at('id="events"')).toBeLessThan(at("<HomeHalls"));
  });
  it("ready-templates catalogue left home; saved templates room stays anchored", () => {
    expect(page).not.toContain("homeReadyTemplatesTitle");
    expect(page).toContain('id="home-templates"');
    expect(read("src/app/home/HomeHalls.tsx")).toContain('id="my-halls"');
  });
  it("title is Today, not a duplicate of My occasions/My events", () => {
    expect(signedIn).toContain("dict.todayTitle");
    expect(signedIn).not.toContain("dict.organizerHomeTitle");
    expect(signedIn).not.toContain("dict.homePersonalTitle");
  });
  it("prepared count is a read-only count, no sweep on home load", () => {
    expect(page).toContain("loadPreparedCounts");
    expect(read("src/app/home/today-data.ts")).toContain("preparedWaitingCounts");
    expect(page).not.toContain("automationOverview");
    expect(page).not.toContain("sweepMyAutomation");
  });
});

describe("signed-out home stops being a second landing", () => {
  const signedOut = page.slice(0, page.indexOf("async function SignedInHome"));
  it("no journey, no halls/templates shells; start + sign-in remain", () => {
    expect(signedOut).not.toContain("<SelfServeJourney");
    expect(signedOut).not.toContain("dict.homeHallsSignedOut");
    expect(signedOut).not.toContain("dict.homeTemplatesSignInWhat");
    expect(signedOut).toContain("<HomeSignInForm");
    expect(signedOut).toContain("dict.exploreDemo");
  });
  it("landing-tile anchors survive as sign-in rows, never dead ends", () => {
    const anchors = read("src/app/home/HomeSignedOutAnchors.tsx");
    for (const id of ["clients", "calendar", "team", "repeat", "my-halls", "home-templates"]) {
      expect(anchors).toContain(`id: "${id}"`);
    }
    expect(signedOut).toContain("<HomeSignedOutAnchors");
  });
});
