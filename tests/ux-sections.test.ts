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
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
describe("sections say what they do", () => {
  it("every dashboard place carries a plain purpose line, EN/AR pure", () => {
    for (const grp of DASHBOARD_PLACES) {
      expect(en[grp.purposeKey], grp.id).toMatch(/[A-Za-z]/);
      expect(en[grp.purposeKey], grp.id).not.toMatch(/[؀-ۿ]/);
      expect(ar[grp.purposeKey], grp.id).toMatch(/[؀-ۿ]/);
      expect(ar[grp.purposeKey], grp.id).not.toMatch(/[A-Za-z]/);
    }
    const group = read("src/components/dashboard/DashboardPlace.tsx");
    expect(group).toContain("dict[def.purposeKey]");
  });

  it("no duplicate room-door cards on Today; readiness surface deleted (Rebuild38)", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).not.toContain("RoomDoors");
    expect(dash).not.toContain("EventReadiness");
  });

  it("guests manager lives in its room, no journey card", () => {
    const gm = read("src/components/GuestManager.tsx");
    // Transform3: embedded in the Guests room; the room bar
    // connects guests → invitation → replies, no card needed.
    expect(gm).toContain("data-guest-manager-embedded");
    expect(gm).not.toContain("data-guests-journey");
    expect(gm).not.toContain("#place-share");
    expect(gm.match(/#place-/g)).toBeNull();
    // The duplicate back link is deleted; HostHeader's parent
    // crumb is the one back path.
    expect(gm.match(/dict\.backToDashboard/g)).toBeNull();
  });
});
