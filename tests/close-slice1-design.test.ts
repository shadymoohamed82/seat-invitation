/**
 * Close-round slice 1 (Frontend/Design) — checks defined before code.
 * (a) No masthead/RSVP flash: a wedding link holds its masthead until
 *     the film fetch settles (known), never paints then covers.
 * (b) Dashboard deeper sections: no opacity-as-colour text leftovers.
 * (c) Envelope carries the couple's hero photo as a scrimmed backdrop;
 *     no photo = the plain envelope, unchanged.
 * (d) A no-hall wedding never says "Our hall" to guests.
 * (e) Halls + conferences persona worlds: own editorial rows, one
 *     clear next step, no other persona's starter.
 * (f) Twin compare chrome uses tokens, not raw hex / opacity text.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const listTsx = (dir: string) =>
  fs.readdirSync(path.join(process.cwd(), dir)).filter((f) => f.endsWith(".tsx"));

describe("(a) film known-at-first-paint, no masthead flash", () => {
  it("film hook reports settled state, incl. failure (never hangs)", () => {
    const src = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(src).toContain("known");
    expect(src).toContain("onKnown");
    // Failure settles too: catch marks known with a null phase.
    expect(src).toMatch(/catch\(\(\) => \{[^}]*setKnown\(true\)/s);
  });
  it.each([
    "src/components/GeneralLinkForm.tsx",
    "src/components/invite/InviteScreen.tsx",
  ])("%s holds masthead only for weddings until film is known", (file) => {
    const src = read(file);
    expect(src).toContain("filmKnown");
    expect(src).toContain('eventType === "wedding"');
    expect(src).toContain("onKnown=");
    // Old flash-prone gate is gone.
    expect(src).not.toContain(
      "const envelopeClosed = filmPhase !== null && !filmOpened;",
    );
  });
});

describe("(b) dashboard opacity leftovers", () => {
  it("no opacity-as-colour text in dashboard sections (disabled stays)", () => {
    const offenders: string[] = [];
    for (const f of listTsx("src/components/dashboard")) {
      const src = read(`src/components/dashboard/${f}`);
      for (const m of src.matchAll(/(?<!disabled:)opacity-(60|70|80)\b/g)) {
        offenders.push(`${f}:${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("(c) envelope photo backdrop", () => {
  it("hero photo backdrops the sealed envelope under a scrim", () => {
    const src = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(src).toContain("envelopePhoto");
    expect(src).toContain("envelopeScrim");
    const css = read("src/components/wedding-film/wedding-film.module.css");
    expect(css).toContain(".envelopePhoto");
    expect(css).toContain("prefers-reduced-motion");
  });
});

describe("(d) no-hall wedding never says 'our hall'", () => {
  it("guest hall heading falls back to 'The place' without a venue", () => {
    const src = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(src).toContain("hasVenue ? dict.choiceGuestHall : dict.thePlace");
  });
});

describe("(e) halls + conferences persona worlds", () => {
  it("templates page renders a persona world for halls/conferences only", () => {
    const src = read("src/app/templates/page.tsx");
    expect(src).toContain("PersonaWorld");
    const world = read("src/app/templates/PersonaWorld.tsx");
    expect(world).toContain("hallWorld");
    expect(world).toContain("confWorld");
    // One clear next step each; no other persona's starter inside.
    expect(world).not.toContain("builtin-wedding");
    expect(world).not.toContain("builtin-annual-dinner");
  });
  it("world copy exists in both languages, attendees vocabulary kept", () => {
    const en = getDict("en") as unknown as Record<string, string>;
    const ar = getDict("ar") as unknown as Record<string, string>;
    for (const k of [
      "hallWorldRow1Title", "hallWorldRow1What", "hallWorldRow2Title",
      "hallWorldRow2What", "hallWorldRow3Title", "hallWorldRow3What",
      "confWorldRow1Title", "confWorldRow1What", "confWorldRow2Title",
      "confWorldRow2What", "confWorldRow3Title", "confWorldRow3What",
    ]) {
      expect(en[k], `en ${k}`).toBeTruthy();
      expect(ar[k], `ar ${k}`).toBeTruthy();
      expect(ar[k], `ar purity ${k}`).not.toMatch(/[A-Za-z]{3,}/);
    }
    expect(en.confWorldRow1What.toLowerCase()).toContain("attendee");
    expect(ar.confWorldRow1What).toContain("الحضور");
  });
});

describe("(f) twin compare token chrome", () => {
  it("PhotoTwinCompare + consequence sheet: tokens, no opacity text", () => {
    for (const f of [
      "src/components/hall-twin/PhotoTwinCompare.tsx",
      "src/components/hall-twin/LayoutConsequenceSheet.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toMatch(/(?<!disabled:)opacity-(70|80)\b/);
      expect(src, f).not.toContain("#C9A227");
    }
  });
  it("3D loading poster is this hall (real tables, venue theme)", () => {
    const src = read("src/components/hall3d/Hall3DView.tsx");
    expect(src).toContain("tables.map");
    expect(src).not.toContain("#2A1D13");
    expect(src).not.toMatch(/(?<!disabled:)opacity-70\b/);
  });
});
