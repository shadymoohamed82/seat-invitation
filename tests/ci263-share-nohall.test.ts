/**
 * CI263 + open gaps:
 * (a) DoorSetupChecklist opacity-as-text leftover -> chrome token.
 * (b) Wedding dashboard share (S8 places): LinksPanel lives in
 *     the Share place (first), #links lands in Share, no badge
 *     is invented for Share.
 * (c) No-hall creation: when no-hall is the live choice, Step 1
 *     shows the no-hall summary + one reveal, not a wall of halls.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DASHBOARD_PLACES, placeForHash, placeNeedCounts, sectionsForPlace } from "@/components/dashboard/dashboardPlaces";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const caps = { hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false };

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
    expect(sectionsForPlace("invitation", caps)).toContain("LinksPanel");
    expect(sectionsForPlace("guests", caps)).not.toContain("LinksPanel");
    expect(DASHBOARD_PLACES.flatMap((pl) => sectionsForPlace(pl.id, caps)).filter((s) => s === "LinksPanel")).toHaveLength(1);
    expect(placeForHash("#links")).toBe("invitation");
  });

  it("Share carries no invented badge; composer renders it as a place", () => {
    expect(placeNeedCounts({ guests: [], seatRequests: 0, hasSeating: false }).invitation).toBe(0);
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("useDashboardPlace(caps)");
    const shareAt = dash.indexOf('placeProps("invitation")');
    expect(dash.indexOf("<LinksPanel")).toBeGreaterThan(shareAt);
    // S4: the one print element is defined above the rooms and
    // rendered Home XOR Night's More — pin place order instead.
    expect(dash.indexOf("<LinksPanel")).toBeLessThan(dash.indexOf('placeProps("night")'));
    expect(dash.indexOf("{printSection}", dash.indexOf("data-night-more"))).toBeGreaterThan(dash.indexOf("data-night-more"));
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
