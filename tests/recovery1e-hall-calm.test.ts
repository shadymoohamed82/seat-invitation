/**
 * REC-1 P1-E hall/My Halls calm (fail-first).
 * Evidence: 390 EN/AR before-screenshots (demo hall surface,
 * builder empty+drawn, My Halls with a saved hall). Defects:
 *  - My-halls card capacity read "· 200 Guests" (empty city left
 *    a leading dot; AR "200 · الضيوف"), spec: "seats 300 guests";
 *  - card footer said "0 past nights" AND "No nights yet" (one
 *    fact twice); "Add my hall" sat above the reusable halls;
 *  - no-photo identity band was a 64px empty swatch with 3 dots;
 *  - demo legend repeated the map legend (gold/burgundy) and its
 *    chrome-ink-2 on the dark live card failed axe contrast (EN);
 *  - 3D pill was a 38px target; builder map carried a booking
 *    legend (Available/Booked/Held/VIP) before any booking exists;
 *  - builder photo card explained itself in two stacked lines;
 *  - custom-hall "Edit map" link sat above the map (map-first).
 * Characterisation: 2D default, 3D explicit tap only, one status
 * row with units, no photo-accurate claim, no ghosts.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(p, "utf8");

describe("P1-E My Halls card: place, capacity with unit, facts once", () => {
  it("capacity copy seats N guests EN + AR, never a bare label", () => {
    expect(getDict("en").hallCapacity.replace("{count}", "300")).toBe(
      "seats 300 guests",
    );
    expect(getDict("ar").hallCapacity.replace("{count}", "300")).toContain("300");
    expect(getDict("ar").hallCapacity).toContain("ضيف");
    const card = read("src/components/HallIdentityCard.tsx");
    expect(card).toContain("capacityLabel");
    expect(card).not.toContain("guestsLabel");
    // Empty city must not leave a leading separator.
    expect(card).toContain("identity.city ?");
  });

  it("no-photo identity is a thin colour strip, not an empty band", () => {
    const card = read("src/components/HallIdentityCard.tsx");
    expect(card).not.toContain("h-16");
    expect(card).toContain("data-hall-colour-strip");
  });

  it("reusable halls lead, Add follows; zero nights said once", () => {
    const home = read("src/app/home/HomeHalls.tsx");
    expect(home.indexOf("halls.map")).toBeLessThan(
      home.indexOf("dict.homeHallsAction"),
    );
    expect(home).toContain("hall.pastNights > 0");
    expect(home).toContain("capacityLabel={dict.hallCapacity}");
  });
});

describe("P1-E hall surface: map first, one status row, readable", () => {
  it("edit-map entry sits below the map, not above it", () => {
    const section = read("src/components/dashboard/HallMapSection.tsx");
    expect(section.indexOf("<SeatMap")).toBeLessThan(
      section.indexOf("dict.editMap"),
    );
  });

  it("no chrome-ink-2 inside the dark live card (axe contrast)", () => {
    const section = read("src/components/dashboard/HallMapSection.tsx");
    const surface = section.slice(section.indexOf('id="hall-surface"'));
    expect(surface).not.toContain("chrome-ink-2");
  });

  it("demo line counts taken seats once, no legend repeat", () => {
    const en = getDict("en").demoHallLegend.replace("{taken}", "8");
    expect(en).toContain("8");
    expect(en).toContain("seats");
    expect(en.toLowerCase()).not.toContain("gold");
    expect(en.toLowerCase()).not.toContain("burgundy");
    const ar = getDict("ar").demoHallLegend.replace("{taken}", "8");
    expect(ar).toContain("8");
    expect(ar).toContain("مقعد");
  });

  it("status row carries tables + seats-taken units EN + AR", () => {
    expect(getDict("en").hallRowFact).toContain("tables");
    expect(getDict("en").hallRowFact).toContain("seats taken");
    expect(getDict("ar").hallRowFact).toContain("مقعد");
    const section = read("src/components/dashboard/HallMapSection.tsx");
    expect(section.match(/data-hall-row/g)).toHaveLength(1);
    // The fact wraps — its units never clip mid-word at 390.
    expect(section).not.toContain("truncate");
  });
});

describe("P1-E builder + 3D entry: calm, explicit, tappable", () => {
  it("3D toolbar pills are 44px targets", () => {
    const chrome = read("src/components/seat-map/SeatMapChrome.tsx");
    const toolbar = chrome.slice(0, chrome.indexOf("HallFeatureZones"));
    expect(toolbar).toContain("min-h-11");
    expect(toolbar).not.toContain('className="rounded-full border px-4 py-2');
  });

  it("builder check-map carries no booking legend", () => {
    const builder = read("src/app/halls/new/HallBuilder.tsx");
    expect(builder.match(/presentation="canvas"/g)).toHaveLength(1); // Product41 one canvas, no check-map duplicate
  });

  it("photo explanation is one honest line, no accuracy claim", () => {
    const builder = read("src/app/halls/new/HallBuilder.tsx");
    expect(builder).not.toContain("hallVisionWhat");
    for (const lang of ["en", "ar"] as const) {
      const line = getDict(lang).hallPhotoWhat;
      expect(line.length).toBeGreaterThan(10);
      expect(line.toLowerCase()).not.toContain("photo-accurate");
      expect(line).not.toContain("مطابقة تمامًا");
    }
    expect(getDict("en").hallPhotoWhat).toContain("check");
  });

  it("characterisation: 2D default, 3D only on explicit tap", () => {
    const map = read("src/components/SeatMap.tsx");
    expect(map).toContain('useState<"2d" | "3d">("2d")');
    const chrome = read("src/components/seat-map/SeatMapChrome.tsx");
    expect(chrome).toContain("onClick: () => onMode(m)"); // Product41 explicit 3D tap via mode switch
    expect(chrome).toContain("onMode={setMode}");
  });
});
