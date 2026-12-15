/**
 * Homepage occasions door (market-readiness, Shady 2026-12-14):
 * individuals beside professionals — seven personal occasions on
 * the landing, each with live sample + start, four persona worlds
 * untouched, EN/AR purity, no price/lock copy.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  OCCASIONS,
  OCCASION_GROUPS,
  occasionStartHref,
  occasionsInGroup,
} from "@/lib/shared/occasions-door";
import { PERSONAS } from "@/lib/shared/persona-front-door";
import { sampleForKey, sampleHref } from "@/lib/shared/template-sample";
import { listBuiltinTemplates } from "@/features/templates";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("occasions door (pure)", () => {
  it("seven occasions: couple four, family three, wedding included", () => {
    expect(OCCASIONS.map((o) => o.key)).toEqual([
      "wedding", "engagement", "katb-kitab", "henna",
      "birthday", "graduation", "baby-shower",
    ]);
    expect(occasionsInGroup("couple")).toHaveLength(4);
    expect(occasionsInGroup("family")).toHaveLength(3);
    expect(OCCASION_GROUPS.map((g) => g.id)).toEqual(["couple", "family"]);
  });

  it("every occasion has a real starter and a real live sample", () => {
    const starters = new Set(listBuiltinTemplates().map((t) => t.id));
    for (const o of OCCASIONS) {
      expect(starters.has(`builtin-${o.key}`), o.key).toBe(true);
      expect(sampleForKey(o.key), o.key).not.toBeNull();
      expect(sampleHref(o.key)).toBe(`/templates/sample/${o.key}`);
      expect(occasionStartHref(o)).toBe(`/events/new?template=builtin-${o.key}`);
    }
  });

  it("the four persona worlds are unchanged and unmixed", () => {
    expect(PERSONAS.map((p) => p.id)).toEqual([
      "weddings", "halls", "conferences", "companies",
    ]);
    const src = read("src/components/OccasionsDoor.tsx");
    for (const pro of ["annual-dinner", "conference", "standing-reception"]) {
      expect(src).not.toContain(pro);
    }
  });

  it("landing: core doors, organizer band, self-serve, quiet occasions (slice I)", () => {
    // Slice I (Shady 2026-12-15): occasions deprioritised as a
    // quiet collapsed index under the core four + organizer
    // band — supersedes the 2026-12-14 occasions-before-journey
    // order. Nothing deleted: sample + start stay inside.
    const page = read("src/app/page.tsx");
    const doors = page.indexOf("<PersonaCards");
    const band = page.indexOf("<OrganizerBand");
    const journey = page.indexOf("<SelfServeJourney");
    const occasions = page.indexOf("<OccasionsDoor");
    expect(doors).toBeGreaterThan(-1);
    expect(band).toBeGreaterThan(doors);
    expect(journey).toBeGreaterThan(band);
    expect(occasions).toBeGreaterThan(journey);
  });

  it("EN/AR purity: occasion copy is one language per dict, no price/lock", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    const keys = [
      "occasionsEyebrow", "occasionsTitle", "occasionsWhat",
      "occasionsCoupleTitle", "occasionsFamilyTitle", "occasionsStart",
      ...OCCASIONS.map((o) => o.whatKey),
    ] as const;
    for (const k of keys) {
      expect(en[k], `en ${k}`).not.toMatch(/[؀-ۿ]/);
      expect(ar[k], `ar ${k}`).toMatch(/[؀-ۿ]/);
      expect(`${en[k]} ${ar[k]}`).not.toMatch(/price|pay|lock|سعر|ادفع|قفل/i);
    }
  });
});
