/**
 * Wave 4 declutter (Shady 2026-12-13): persona doors are clean,
 * focused journeys — each door shows ONLY its own world.
 * - a persona door lists only its own starter (wedding door never
 *   shows company/conference/standing starters, and vice versa);
 * - halls door shows the my-halls entry and no starter soup;
 * - the deliberate all-templates gallery still shows everything
 *   (separation, not deletion — flexibility kept);
 * - arriving at /events/new from a door keeps that focus: other
 *   setups / kinds / hall types sit behind a deliberate reveal,
 *   and the demo (annual-dinner) card does not bleed in;
 * - one gold primary per door screen; other personas are reached
 *   only via a quiet deliberate switch, never chip soup on top.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PERSONAS,
  filterStartersForPersona,
  personaForStarterId,
  personaStarterId,
} from "@/lib/shared/persona-front-door";
import { listBuiltinTemplates } from "@/features/templates";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("persona door separation (pure)", () => {
  it("each door owns exactly its starter; halls owns none", () => {
    expect(personaStarterId("weddings")).toBe("builtin-wedding");
    expect(personaStarterId("conferences")).toBe("builtin-conference");
    expect(personaStarterId("companies")).toBe("builtin-annual-dinner");
    expect(personaStarterId("halls")).toBeNull();
  });

  it("a door shows only its own world — no wrong-persona soup", () => {
    const starters = listBuiltinTemplates();
    for (const persona of PERSONAS) {
      const visible = filterStartersForPersona(persona.id, starters);
      // Market journey: the weddings world is the couple's whole
      // journey (wedding/engagement/katb-kitab/henna); every other
      // door still owns exactly its one starter, halls none.
      const own =
        persona.id === "weddings"
          ? ["builtin-wedding", "builtin-engagement", "builtin-katb-kitab", "builtin-henna"]
          : personaStarterId(persona.id)
            ? [personaStarterId(persona.id)]
            : [];
      expect(visible.map((t) => t.id)).toEqual(own);
    }
    // The wedding door, named plainly (Shady's complaint):
    const weddingDoor = filterStartersForPersona("weddings", starters).map(
      (t) => t.id,
    );
    expect(weddingDoor).not.toContain("builtin-annual-dinner");
    expect(weddingDoor).not.toContain("builtin-conference");
    expect(weddingDoor).not.toContain("builtin-standing-reception");
  });

  it("the deliberate all-gallery still shows every starter", () => {
    const starters = listBuiltinTemplates();
    expect(filterStartersForPersona(null, starters).map((t) => t.id)).toEqual(
      starters.map((t) => t.id),
    );
  });

  it("starter arrival maps back to its door (focus survives the tap)", () => {
    expect(personaForStarterId("builtin-wedding")).toBe("weddings");
    expect(personaForStarterId("builtin-conference")).toBe("conferences");
    expect(personaForStarterId("builtin-annual-dinner")).toBe("companies");
    expect(personaForStarterId("builtin-standing-reception")).toBe("halls");
    expect(personaForStarterId("some-owned-template")).toBeNull();
    expect(personaForStarterId(null)).toBeNull();
  });
});

describe("door surfaces stay decluttered (structural)", () => {
  it("gallery: persona view filters starters, switch is quiet + below", () => {
    const page = read("src/app/templates/page.tsx");
    // S3: one key source; chips/finder/switch wall all gone.
    expect(page).toContain("catalogueForPersona(persona)"); // Product41 one catalogue, persona-filtered
    expect(page).not.toContain("doorSwitchTitle");
    expect(page).not.toContain("TemplateFinder");
    // Exactly one gold primary style site for the starter action
    // (plus halls entry / all-view chips, gated by persona).
    expect(page.match(/btn-primary/g)?.length).toBeLessThanOrEqual(4);
  });

  it("/events/new from a door: focus + no demo bleed", () => {
    const page = read("src/app/events/new/page.tsx");
    expect(page).toContain("personaForStarterId");
    const form = read("src/components/NewEventForm.tsx");
    // Demo card renders only when NOT arriving through a door.
    expect(form).toMatch(/!persona && !signedIn && demoHref/);
    expect(form).toContain("focusStarterKey");
  });

  it("picker + shape: other worlds behind a deliberate reveal", () => {
    const picker = read("src/components/TemplatePicker.tsx");
    expect(picker).toContain("focusStarterKey");
    expect(picker).toContain("doorOtherSetups");
    const shape = read("src/components/new-event/StepShape.tsx");
    expect(shape).toContain("doorChangeKind");
    expect(shape).toContain("doorOtherHalls");
  });

  it("homepage: doors primary, demo proof demoted, no duplicate golds", () => {
    const page = read("src/app/page.tsx");
    // The standalone gold New-event row duplicated every door.
    expect(page).not.toMatch(/href="\/events\/new"[\s\S]{0,120}btn-primary/);
    // Demo hero keeps ONE action (guests duplicate removed there).
    expect(page).not.toContain("handoverGoGuests");
    expect(page).toContain("See a sample night"); // Design40 sample link copy replaces heroTryDemo on landing
    expect(page).toContain("data-demo-guest-cta"); // on the artefact link itself — the one sample way
    expect(read("src/components/design/TwoFaceArtefact.tsx")).not.toContain("data-demo-guest-cta");
  });

  it("no monogram seal/stamp anywhere a visitor/host/guest meets it", () => {
    for (const f of [
      "src/app/page.tsx",
      "src/app/home/page.tsx",
      "src/components/invite/InviteScreen.tsx",
      "src/components/invite/EntryCard.tsx",
      "src/components/wedding-film/WeddingFilmSection.tsx",
      "src/components/settings/IdentityPreview.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain("night-seal");
      expect(src, f).not.toContain("openSeal");
    }
    expect(read("public/favicon.svg")).not.toContain(">M<");
    // Wedding music starts from a labelled control, not a stamp.
    // Premium slice 2: the sealed envelope itself is that control,
    // aria-labelled filmTapToOpen (was filmPlayInvitation).
    expect(read("src/components/wedding-film/WeddingFilmSection.tsx")).toContain(
      "filmTapToOpen",
    );
  });

  it("cabaret hall retired from every offer (existing events keep working)", async () => {
    const { RETIRED_VENUE_IDS } = await import(
      "@/lib/shared/retired-venues"
    );
    const { OFFERED_HALL_TYPES } = await import(
      "@/lib/shared/layout-generation"
    );
    const { DEFAULT_VENUES, listBuiltInVenues } = await import(
      "@/features/seating"
    );
    expect(RETIRED_VENUE_IDS).toContain("cabaret-hall");
    expect(OFFERED_HALL_TYPES).not.toContain("cabaret");
    expect(DEFAULT_VENUES.map((v) => v.id)).not.toContain("cabaret-hall");
    expect((await listBuiltInVenues()).map((v) => v.id)).not.toContain(
      "cabaret-hall",
    );
  });

  it("declutter copy exists EN+AR, language-pure", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    for (const key of [
      "doorOtherSetups",
      "doorChangeKind",
      "doorOtherHalls",
    ] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(ar[key].length).toBeGreaterThan(0);
      expect(ar[key]).toMatch(/[\u0600-\u06FF]/);
      expect(en[key]).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
});
