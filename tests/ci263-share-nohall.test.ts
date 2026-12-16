/**
 * CI263 + open gaps:
 * (a) DoorSetupChecklist opacity-as-text leftover -> chrome token.
 * (b) Wedding dashboard share: LinksPanel lives in Share & print
 *     (first), #links opens Share, and a wedding/confirmation
 *     dashboard starts with Share open (one link = first job).
 * (c) No-hall creation: when no-hall is the live choice, Step 1
 *     shows the no-hall summary + one reveal, not a wall of halls.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DASHBOARD_GROUPS, groupForHash, initialOpenGroups } from "@/components/dashboard/dashboardGroups";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const calm = { tonight: 0, guests: 0, seating: 0, share: 0, access: 0 };

describe("CI263 opacity leftover", () => {
  it("DoorSetupChecklist hint uses the chrome ink token, no opacity text", () => {
    const src = read("src/components/dashboard/DoorSetupChecklist.tsx");
    expect(src).not.toMatch(/(?<!disabled:)opacity-(60|70|80)\b/);
    expect(src).toContain("var(--chrome-ink-2)");
    expect(src).toContain("dict.doorLinkHint");
  });
});

describe("wedding dashboard share", () => {
  it("LinksPanel is first in Share, absent from Guests, exactly once", () => {
    const share = DASHBOARD_GROUPS.find((g) => g.id === "share")!;
    const guests = DASHBOARD_GROUPS.find((g) => g.id === "guests")!;
    expect(share.sections[0]).toBe("LinksPanel");
    expect(guests.sections).not.toContain("LinksPanel");
    expect(DASHBOARD_GROUPS.flatMap((g) => g.sections).filter((s) => s === "LinksPanel")).toHaveLength(1);
    expect(groupForHash("#links")).toBe("share");
  });

  it("shareFirst opens Share with no invented badge; calm default unchanged", () => {
    expect(initialOpenGroups(calm).share).toBe(false);
    expect(initialOpenGroups(calm, { shareFirst: true }).share).toBe(true);
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("useDashboardGroups(groupNeeds, { shareFirst })");
    // Composer renders LinksPanel inside the share group, before print.
    const shareAt = dash.indexOf('groupProps("share")');
    expect(dash.indexOf("<LinksPanel")).toBeGreaterThan(shareAt);
    expect(dash.indexOf("<LinksPanel")).toBeLessThan(dash.indexOf("<PrintSection"));
  });
});

describe("no-hall creation", () => {
  it("hall grid collapses behind a reveal when no-hall is chosen", () => {
    const src = read("src/components/new-event/StepShape.tsx");
    expect(src).toContain("const showHallGrid = !noHall || hallsRevealed;");
    expect(src).toContain("dict.noHallChosen");
    expect(src).toContain("dict.addHallInstead");
    expect(src).toContain("setHallsRevealed(true)");
  });

  it("copy exists EN+AR, Arabic pure", () => {
    const en = getDict("en") as unknown as Record<string, string>;
    const ar = getDict("ar") as unknown as Record<string, string>;
    for (const k of ["noHallChosen", "addHallInstead"]) {
      expect(en[k], `en ${k}`).toBeTruthy();
      expect(ar[k], `ar ${k}`).toBeTruthy();
      expect(ar[k], `ar purity ${k}`).not.toMatch(/[A-Za-z]{3,}/);
    }
  });
});
