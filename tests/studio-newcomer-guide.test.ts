/**
 * Newcomer guided first-step aid inside /studio — checks defined
 * before code (2026-12-17, Shady 20:50: creative helping aids for
 * newcomers, one interconnected system, premium original identity).
 * One calm path occasion → names → look → details → share, example
 * starting points, teddy in context (nameless, draggable, absent
 * formal guest/door), gentle wayfinding, choice diet, Waheed
 * visible. Named defects fixed: duplicated "Invitation design"
 * eyebrow, 390 preview below the fold.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  STUDIO_GUIDE_STEPS,
  exampleStudioDraft,
  studioGuideState,
} from "@/lib/shared/studio-guide";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";
import { mascotSurface } from "@/lib/mascot-companion";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const NOW = Date.parse("2026-12-17T12:00:00Z");

describe("one calm path, one next step", () => {
  it("is exactly occasion → names → look → details → share (Shape S4)", () => {
    expect(STUDIO_GUIDE_STEPS.map((s) => s.id)).toEqual([
      "occasion",
      "names",
      "look",
      "details",
      "share",
    ]);
  });

  it("a newcomer is pointed at names first (emotion before features)", () => {
    const state = studioGuideState(defaultStudioDraft("wedding", NOW));
    expect(state.next).toBe("names");
    expect(state.done).toContain("occasion");
    expect(state.done).not.toContain("share");
  });

  it("names done → look; look touched + date → share (Shape S4)", () => {
    const named = {
      ...defaultStudioDraft("wedding", NOW),
      name: "Layla & Omar",
      date: "2027-06-12T19:00",
    };
    expect(studioGuideState(named).next).toBe("look");
    const designed = { ...named, designId: "quiet-line" as const };
    expect(studioGuideState(designed).next).toBe("share");
    expect(studioGuideState(designed).done).toEqual([
      "occasion",
      "names",
      "look",
      "details",
    ]);
  });

  it("every step anchors to a real Studio section (wayfinding)", () => {
    const client = read("src/components/studio/StudioClient.tsx");
    for (const step of STUDIO_GUIDE_STEPS) {
      expect(client, step.anchor).toContain(`anchor="${step.anchor}"`);
    }
  });
});

describe("example starting points", () => {
  it("fills an editable example for each launch occasion, both languages", () => {
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      for (const occasion of [
        "wedding",
        "engagement",
        "birthday",
        "graduation",
      ] as const) {
        const ex = exampleStudioDraft(occasion, dict, NOW);
        expect(ex.occasion).toBe(occasion);
        expect(ex.name.trim()).not.toBe("");
        expect(ex.date).not.toBe("");
        expect(ex.place.trim()).not.toBe("");
        expect(ex.program.length).toBeGreaterThan(0);
        // Persona-true defaults survive the example.
        expect(ex.linkMode).toBe("general");
        expect(ex.pickMode).toBe("instant");
      }
    }
  });

  it("example copy is language-pure", () => {
    const en = exampleStudioDraft("wedding", getDict("en"), NOW);
    expect(en.name + en.place + en.inviteText).not.toMatch(/[؀-ۿ]/);
    const ar = exampleStudioDraft("wedding", getDict("ar"), NOW);
    expect(ar.name).toMatch(/[؀-ۿ]/);
    expect(ar.inviteText).not.toMatch(/[A-Za-z]/);
  });
});

describe("named Studio defects", () => {
  const client = read("src/components/studio/StudioClient.tsx");

  it("the design eyebrow appears once, not duplicated in the header", () => {
    expect(client.match(/dict\.designCatalogueTitle/g)).toBeNull(); // Transform1: step title only
    // Shape S4: only as the look section aria-label; the visible
    // heading is the numbered step, never the page-header eyebrow.
    const header = client.slice(
      client.indexOf("<header"),
      client.indexOf("</header>"),
    );
    expect(header).not.toContain("designCatalogueTitle");
  });

  it("preview leads on a phone and stays beside the editor on desktop", () => {
    expect(client).toContain("order-first");
    expect(client).toContain("lg:order-none");
    // Occasion choice lives inside the editor column, so on a
    // phone the guest preview is the first thing under the guide.
    const gridAt = client.indexOf("lg:grid-cols-[1fr_380px]");
    const occasionAt = client.indexOf('data-studio-occasion');
    expect(occasionAt).toBeGreaterThan(gridAt);
  });

  it("names come before design in the editor (emotion first)", () => {
    expect(client.indexOf('anchor="studio-names"')).toBeLessThan(
      client.indexOf('anchor="studio-design"'),
    );
  });
});

describe("teddy in context", () => {
  it("the nameless draggable companion is present in the Studio", () => {
    expect(mascotSurface("/studio")).toBe("companion");
  });

  it("still absent from formal guest, door and check-in faces", () => {
    for (const p of ["/invite/abc", "/door/abc", "/checkin/abc"]) {
      expect(mascotSurface(p), p).toBe("hidden");
    }
  });

  it("the guide speaks gently, names no mascot, exposes no internals", () => {
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      const copy = [
        dict.studioGuideTitle,
        dict.studioGuideWhat,
        dict.studioGuideTeddy,
        dict.studioGuideExample,
        dict.studioGuideExampleWhat,
      ].join(" ");
      expect(copy).not.toMatch(/qr|price|lock|register|سعر|قفل/i);
    }
    expect(getDict("en").studioGuideTitle).not.toMatch(/[؀-ۿ]/);
    expect(getDict("ar").studioGuideTitle).toMatch(/[؀-ۿ]/);
    expect(getDict("ar").studioGuideWhat).not.toMatch(/[A-Za-z]/);
  });
});
