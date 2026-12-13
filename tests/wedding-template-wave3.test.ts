/**
 * Wave 3 Slice 2 — wedding template rebuild (atlas W3-02, audit T1).
 * Shady 2026-12-13: the couple has ONE link they send to all
 * guests (location, photos, their story — film Wave 4). Wedding
 * starter/preset = hall + one general link + QR by default;
 * private links remain the host's explicit choice; every default is a visible chip; card
 * copy matches the real defaults exactly, EN + AR.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { dicts } from "@/lib/i18n";
import { EVENT_TYPE_PRESETS, applyEventTypePreset } from "@/lib/shared/new-event-presets";
import { defaultChipsFor } from "@/lib/shared/default-chips";
import { getBuiltinTemplate, templateSummary } from "@/features/templates";

const en = dicts.en;
const ar = dicts.ar;
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");

describe("wedding defaults: hall + ONE link for all guests + QR (Shady 2026-12-13)", () => {
  it("wedding preset includes hall, meals, general one-link, QR; approval offered via pick dial", () => {
    expect(EVENT_TYPE_PRESETS.wedding).toEqual({
      hall: true, meals: true, linkMode: "general", pickMode: "instant", doorMode: "qr",
    });
    // Companies/conferences stay instant + unchanged.
    expect(EVENT_TYPE_PRESETS["annual-dinner"].pickMode).toBe("instant");
    expect(EVENT_TYPE_PRESETS.conference).toEqual({
      hall: false, meals: false, linkMode: "private", pickMode: "instant", doorMode: "qr",
    });
  });

  it("picking wedding fills hall/one-link/QR; a hand-picked private link is never overwritten", () => {
    const current = { noHall: true, meals: [], linkMode: "private" as const, pickMode: "approval" as const, doorMode: "name-list" as const };
    const filled = applyEventTypePreset("wedding", new Set(), current);
    expect(filled.noHall).toBe(false);
    expect(filled.meals).toHaveLength(2);
    expect(filled.linkMode).toBe("general");
    expect(filled.doorMode).toBe("qr");
    const kept = applyEventTypePreset("wedding", new Set(["hall", "doorMode", "linkMode"]), current);
    expect(kept.noHall).toBe(true);
    expect(kept.doorMode).toBe("name-list");
    expect(kept.linkMode).toBe("private"); // private links stay available
  });

  it("wedding starter snapshot mirrors the preset with a real hall", () => {
    const s = getBuiltinTemplate("builtin-wedding")!.snapshot;
    expect(s.hall).not.toBeNull();
    expect(s.hall!.venueId).toBe("grand-hall");
    expect(s.hall!.layout.length).toBeGreaterThan(0);
    expect(s.mealOptions).toHaveLength(2);
    expect(s.linkMode).toBe("general");
    expect(s.generalOpen).toBe(true);
    expect(s.doorMode).toBe("qr");
    expect(s.eventType).toBe("wedding");
  });
});

describe("visible-default chips tell the whole setup, EN + AR", () => {
  const wedding = { hall: true, mealCount: 2, linkMode: "general" as const, pickMode: "instant" as const, doorMode: "qr" as const, household: true };

  it("wedding chips name hall, meals, one link for all guests, seat picks, QR door", () => {
    const labels = defaultChipsFor(wedding, en).map((c) => c.label);
    expect(labels).toEqual([en.chipHallRound, "2 meals", en.chipLinksWeddingOne, en.chipPickInstant, en.chipDoorQr]);
    const arLabels = defaultChipsFor(wedding, ar).map((c) => c.label);
    expect(arLabels).toEqual([ar.chipHallRound, "2 وجبات", ar.chipLinksWeddingOne, ar.chipPickInstant, ar.chipDoorQr]);
    for (const l of arLabels) expect(l).not.toMatch(/[A-Za-z]{3,}/);
  });

  it("no-hall / general / name-list states are chips too — nothing silent", () => {
    const labels = defaultChipsFor(
      { hall: false, mealCount: 0, linkMode: "general", pickMode: "approval", doorMode: "name-list" }, en,
    ).map((c) => c.label);
    expect(labels).toContain(en.chipHallNone);
    expect(labels).toContain(en.eventTypeSummaryNoMeals);
    expect(labels).toContain(en.chipLinksGeneral);
    expect(labels).toContain(en.chipDoorNameList);
    // No seats to pick without a hall: no pick chip pretending otherwise.
    expect(labels).not.toContain(en.chipPickApproval);
  });

  it("starter summary chips agree with the snapshot (card = truth)", () => {
    const t = getBuiltinTemplate("builtin-wedding")!;
    const sum = templateSummary(t);
    const chips = defaultChipsFor(
      { hall: sum.venueName !== null, seatingOff: sum.seatingOff, mealCount: sum.meals.length, linkMode: sum.linkMode, pickMode: sum.pickMode, doorMode: sum.doorMode, household: true },
      en,
    ).map((c) => c.label);
    expect(chips).toContain(en.chipHallRound);
    expect(chips).toContain(en.chipLinksWeddingOne);
    expect(chips).toContain(en.chipDoorQr);
    expect(chips).not.toContain(en.chipDoorNameList);
  });
});

describe("card copy matches real defaults exactly", () => {
  it("EN + AR wedding desc promise hall/one-link/QR, never private-per-family/name-list/no-seats", () => {
    expect(en.starterWeddingDesc).toContain("one link for all your guests");
    expect(en.starterWeddingDesc).toContain("QR door");
    expect(en.starterWeddingDesc.toLowerCase()).not.toContain("private");
    expect(en.personaWeddingsWhat).toContain("one invitation link for all your guests");
    expect(en.personaWeddingsWhat.toLowerCase()).not.toContain("private link");
    expect(en.starterWeddingDesc.toLowerCase()).not.toContain("name-list");
    expect(en.eventTypeWeddingDesc.toLowerCase()).not.toContain("no seats");
    expect(ar.starterWeddingDesc).toContain("رابط واحد لكل ضيوفكم");
    expect(ar.starterWeddingDesc).not.toContain("خاص لكل أسرة");
    expect(ar.eventTypeWeddingDesc).not.toContain("من غير مقاعد");
    // Persona-true guide: no company-spread copy on the one-link default.
    expect(en.linkGeneralGuide).toContain("send it to all your guests");
    expect(en.linkGeneralGuide.toLowerCase()).not.toContain("company");
    expect(ar.linkGeneralGuide).not.toContain("الشركة");
  });
});

describe("wedding extras surface is honest (available vs coming, no dead buttons)", () => {
  it("photos ≤7 + royalty-free music named as coming; upload waits for storage + rights", () => {
    expect(en.weddingPhotosBody).toContain("7");
    expect(en.weddingMusicBody.toLowerCase()).toContain("royalty-free");
    expect(en.weddingMusicBody.toLowerCase()).toContain("never stored");
    expect(ar.weddingPhotosBody).toContain("٧");
    const src = read("src/components/new-event/WeddingExtras.tsx");
    expect(src).toContain("weddingComingSoon");
    expect(src).not.toMatch(/type="file"/);
    // No price/lock/registration copy on this host surface either.
    expect(src.toLowerCase()).not.toMatch(/activation|publish pass|price/);
  });

  it("chips are tappable in the creation form and rendered on starter rows", () => {
    expect(read("src/components/new-event/StepShape.tsx")).toContain("DefaultChips");
    expect(read("src/components/TemplateRow.tsx")).toContain("defaultChipsFor");
  });
});
