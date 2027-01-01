/**
 * Simplify2 — ONE Create instead of three doors + AI separate.
 * Face: spine Create is one direct door to /studio; landing,
 * signed-out home, demo banner, journey and launch-4 template
 * cards land on the same Create. Behind curtain: professional
 * setup (/events/new) and starting designs (/templates) are
 * quiet disclosures inside Create, AI stays the teddy in Create.
 * Dead TemplateFinder deleted. Teddy/pill untouched (Shady).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { spineDestinations, SPINE_COPY } from "@/components/nav-spine-model";

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("simplify2 one create", () => {
  it("spine Create is one direct destination, no menu, both variants", () => {
    for (const variant of ["personal", "business"] as const) {
      const create = spineDestinations(variant).find((d) => d.id === "create");
      expect(create?.href).toBe("/studio");
      expect(create?.menu).toBeUndefined();
    }
    // Deleted menu copy, EN/AR parity kept by construction.
    for (const lang of ["en", "ar"] as const) {
      expect(Object.keys(SPINE_COPY[lang])).not.toContain("designs");
      expect(Object.keys(SPINE_COPY[lang])).not.toContain("newOccasion");
    }
  });

  it("face doors land on the one Create", () => {
    expect(read("src/app/page.tsx")).toMatch(/data-entrance="invitations"[^>]*|href="\/studio"[^>]*data-entrance="invitations"/s);
    expect(read("src/app/page.tsx")).not.toContain('href="/templates" data-entrance="invitations"');
    expect(read("src/app/home/page.tsx")).not.toContain('href="/events/new"');
    expect(read("src/components/DemoBanner.tsx")).toContain('href: "/studio"');
    expect(read("src/components/SelfServeJourney.tsx")).toContain('href="/studio"');
  });

  it("launch-4 template cards start in Create with occasion preset", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    // Coherence36: start href law lives in the one catalogue.
    expect(card).toContain("startHrefFor(entry, lang)");
    const catalogue = read("src/components/templates/template-catalogue.ts");
    expect(catalogue).toContain("/studio?occasion=");
    // Professional starters keep the professional setup.
    expect(catalogue).toContain("/events/new?template=");
    const studio = read("src/app/studio/page.tsx");
    expect(studio).toContain("isStudioOccasion");
    expect(studio).toContain("initialOccasion");
  });

  it("professional strength is one visible link in Create, curtain deleted", () => {
    // Product41 delete-first: StudioCurtain + designs detour gone;
    // the professional link lives in the defaults panel.
    expect(existsSync(path.join(root, "src/components/studio/StudioCurtain.tsx"))).toBe(false);
    const chips = read("src/components/studio/StudioChips.tsx");
    expect(chips).toContain('data-create-professional');
    expect(chips).toContain('localizedHref("/events/new", lang)');
    expect(chips).not.toMatch(/setInterval|autoSend/);
  });

  it("dead TemplateFinder and its lib are gone", () => {
    expect(existsSync(path.join(root, "src/components/templates/TemplateFinder.tsx"))).toBe(false);
    expect(existsSync(path.join(root, "src/lib/shared/template-finder.ts"))).toBe(false);
    for (const dict of ["src/lib/i18n/en.ts", "src/lib/i18n/ar.ts"]) {
      expect(read(dict)).not.toMatch(/finderTitle:/);
    }
  });
});
