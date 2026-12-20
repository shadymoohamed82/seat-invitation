/**
 * Ceremony2 merge must-fixes (coordinator): L1 privacy toggle in
 * Settings (EN/AR pure), OccasionSampleCeremony mounted in the
 * templates sample walk, celebration on the simple-confirmation
 * card, and single-source sample dates for every single-day world.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { OCCASION_WORLDS, worldCountdownTarget } from "@/lib/shared/occasion-worlds";

const read = (p: string) => readFileSync(p, "utf-8");

describe("ceremony2 merge must-fixes", () => {
  it("L1: showInCeremony toggle in Settings, independent of film toggle", () => {
    const settings = read("src/components/settings/WeddingFilmSection.tsx")
      + read("src/components/settings/InvitationEditorShell.tsx");
    expect(settings).toContain("checked={film.showInCeremony}");
    expect(settings).toContain("update({ ...film, showInCeremony: e.target.checked })");
    expect(settings).toContain("dict.filmShowInCeremony");
    expect(en.filmShowInCeremony).toMatch(/photos, programme and music/);
    expect(ar.filmShowInCeremony).toMatch(/صورنا/);
    // Language purity: no Arabic in EN, no Latin words in AR copy.
    expect(en.filmShowInCeremonyWhat).not.toMatch(/[؀-ۿ]/);
    expect(ar.filmShowInCeremonyWhat).not.toMatch(/[A-Za-z]{3,}/);
  });

  it("OccasionSampleCeremony mounted in SamplePreview with the seal gate", () => {
    const preview = read("src/components/templates/SamplePreview.tsx");
    expect(preview).toContain("<OccasionSampleCeremony");
    expect(preview).toContain("isOccasionCeremony(def.key)");
  });

  it("arch-seal success rides EntryCard, the simple-confirmation surface", () => {
    const card = read("src/components/invite/EntryCard.tsx");
    expect(card).toContain("<ArchSealSuccess");
    expect(card).toContain("simpleConfirmation");
  });

  it("every single-day world: displayed date and countdown share sampleAt", () => {
    const now = Date.parse("2026-12-15T12:00:00+02:00");
    for (const world of Object.values(OCCASION_WORLDS)) {
      if (world.key === "conference" || world.key === "halls") continue;
      expect(world.sampleAt, world.key).toBeTruthy();
      expect(world.countdownDays, world.key).toBeNull();
      const target = worldCountdownTarget(world, now);
      if (world.noCountdown) expect(target, world.key).toBeNull();
      else expect(target, world.key).toBe(Date.parse(world.sampleAt!));
    }
  });
});
