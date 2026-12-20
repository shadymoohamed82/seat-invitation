import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listBuiltinTemplates } from "@/features/templates";
import { sampleForKey, sampleHref } from "@/lib/shared/template-sample";
import { getDict } from "@/lib/i18n";

/**
 * Simplification slice 1 (2026-12-19, Shady: too many solutions,
 * craft suffering — delete/merge first, one way per job).
 * A1 dead components + their src-dead lib, B3 command palettes
 * (destinations already visible on the same surfaces; only the
 * Ctrl-K accelerator goes). Guides verified NOT duplicates of
 * spine/help and kept; teddy, lost-pill, spine, contextual hints
 * and /help untouched (Shady decision / keep list).
 */
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const exists = (p: string) => existsSync(join(process.cwd(), p));

describe("simplify1 A1: dead landing components are gone", () => {
  it("PersonaCards, OccasionsDoor, OrganizerFrontDoor deleted", () => {
    for (const f of [
      "src/components/PersonaCards.tsx",
      "src/components/OccasionsDoor.tsx",
      "src/components/OrganizerFrontDoor.tsx",
      // Cascade: only OccasionsDoor consumed this lib in src.
      "src/lib/shared/occasions-door.ts",
    ]) {
      expect(exists(f), f).toBe(false);
    }
  });

  it("occasion starter/sample integrity survives the lib deletion", () => {
    const starters = new Set(listBuiltinTemplates().map((t) => t.id));
    for (const key of [
      "wedding", "engagement", "katb-kitab", "henna",
      "birthday", "graduation", "baby-shower",
    ] as const) {
      expect(starters.has(`builtin-${key}`), key).toBe(true);
      expect(sampleForKey(key), key).not.toBeNull();
      expect(sampleHref(key)).toBe(`/templates/sample/${key}`);
    }
  });
});

describe("simplify1 B3: command palettes deleted, nav stays", () => {
  it("both palette components and cmdk material are gone", () => {
    expect(exists("src/components/host-menu/CommandPalette.tsx")).toBe(false);
    expect(exists("src/app/home/HomeCommandPalette.tsx")).toBe(false);
    expect(read("src/components/host-menu/HostMenu.tsx")).not.toContain("CommandPalette");
    expect(read("src/app/home/page.tsx")).not.toContain("HomeCommandPalette");
    expect(read("src/app/globals.css")).not.toContain(".cmdk");
    expect(read("src/app/identity.css")).not.toContain(".cmdk");
  });

  it("the one way per job remains visible on both surfaces", () => {
    // Dashboard rail still renders every destination the palette listed.
    const menu = read("src/components/host-menu/HostMenu.tsx");
    expect(menu).toContain('visibleDestinations("rail", caps)');
    expect(menu).toContain('visibleDestinations("bar", caps)');
    // Home still lists the organizer's own occasions on the page itself.
    expect(read("src/app/home/page.tsx")).toContain("home.upcoming");
  });
});

describe("simplify1 keep list: guides, spine, hints, help, teddy", () => {
  it("guides kept — unique jobs, not spine/help copies", () => {
    // Transform1: guide duplicated the steps and died; summary
    // rows are wayfinding, example-draft action survives in names.
    expect(read("src/components/studio/StudioClient.tsx")).toContain("<StudioStep");
    expect(read("src/components/studio/StudioClient.tsx")).toContain("exampleStudioDraft");
    // Transform3: InvitationJourneyGuide died too — the rooms
    // are the map; no guide card above the settings form.
    expect(read("src/app/events/[id]/settings/page.tsx")).not.toContain(
      "InvitationJourneyGuide",
    );
    expect(exists("src/components/settings/InvitationJourneyGuide.tsx")).toBe(false);
  });

  it("spine, contextual hints, /help and the assistant stay mounted", () => {
    expect(exists("src/components/NavSpine.tsx")).toBe(true);
    expect(exists("src/components/help/ContextualHint.tsx")).toBe(true);
    expect(exists("src/app/help/page.tsx")).toBe(true);
    expect(read("src/app/layout.tsx")).toContain("<AiAssistant>");
  });
});

describe("simplify1 i18n: exclusive keys deleted, parity kept", () => {
  it("deleted-code keys are gone from both dictionaries", () => {
    const en = getDict("en") as unknown as Record<string, string>;
    const ar = getDict("ar") as unknown as Record<string, string>;
    for (const k of [
      "personaFrontDoorTitle", "personaFrontDoorWhat", "personaDoorOpen",
      "occasionsEyebrow", "occasionsQuietTitle", "occasionsQuietWhat",
      "occasionsStart", "organizerBandCta", "occasionsTitle",
      "occasionsWhat", "occasionsCoupleTitle", "occasionsFamilyTitle",
      "occasionWeddingWhat", "occasionBirthdayWhat",
      "commandPaletteOpen", "commandPaletteTitle",
      "commandPalettePlaceholder", "commandPaletteEmpty", "homeCommandOpen",
    ]) {
      expect(en[k], `en ${k}`).toBeUndefined();
      expect(ar[k], `ar ${k}`).toBeUndefined();
    }
    // Shared keys the surviving surfaces still render stay.
    for (const k of ["organizerBandTitle", "organizerBandWhat", "gallerySeeSample"]) {
      expect(en[k], `en ${k}`).toBeTruthy();
      expect(ar[k], `ar ${k}`).toBeTruthy();
    }
    expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort());
  });
});
