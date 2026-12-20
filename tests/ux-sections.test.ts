/**
 * UX-C — event sections connected: one journey, persona-true.
 * The dashboard sections existed; nothing connected them into
 * add guests → share invitation → replies → (seat) → (door),
 * and a fresh event read "all calm" with no next step. These
 * pins hold the readiness leaf + place purpose lines + the
 * guests-page connection line. Opted-out capabilities never
 * appear as steps (confirmation-only wedding: no hall/door nag).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DASHBOARD_PLACES } from "@/components/dashboard/dashboardPlaces";

const read = (p: string) => readFileSync(p, "utf8");
describe("sections say what they do", () => {
  it("every dashboard place carries a plain purpose line, EN/AR pure", () => {
    for (const grp of DASHBOARD_PLACES) {
      expect(grp.purposeEn, grp.id).toMatch(/[A-Za-z]/);
      expect(grp.purposeEn, grp.id).not.toMatch(/[؀-ۿ]/);
      expect(grp.purposeAr, grp.id).toMatch(/[؀-ۿ]/);
      expect(grp.purposeAr, grp.id).not.toMatch(/[A-Za-z]/);
    }
    const group = read("src/components/dashboard/DashboardPlace.tsx");
    expect(group).toContain("purposeAr");
    expect(group).toContain("purposeEn");
  });

  it("room doors mounted on home; readiness surface deleted (P3)", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("RoomDoors");
    expect(dash).not.toContain("EventReadiness");
  });

  it("guests page connects guests → invitation → replies with one next link", () => {
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).toContain("data-guests-journey");
    // Transform2: one next link, to the Invitation room by its
    // current anchor — never the retired Share section name.
    expect(gm).toContain("#place-invitation");
    expect(gm).not.toContain("#place-share");
    expect(gm.match(/#place-/g)).toHaveLength(1);
    // The duplicate back link is deleted; HostHeader's parent
    // crumb is the one back path.
    expect(gm.match(/dict\.backToDashboard/g)).toBeNull();
  });
});
