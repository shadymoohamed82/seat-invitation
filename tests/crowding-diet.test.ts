import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Crowding diet (Shady 2026-12-19: "فيه زحمة... ركز علينا احنا").
 * Measured before (390 EN, DOM): studio 41 choices/18 gold,
 * templates 25/6 with the first card below the fold, home
 * signed-out 24 choices with "New event" three times, help 28/19,
 * landing repeating the demo explanation twice. Waheed: one
 * distinct element + one next step, choice diet, gold ~10%.
 * Subtraction only — everything removed stays reachable in the
 * nav spine / places / sign-in, nothing is lost, nothing forced.
 */
const read = (p: string) => readFileSync(p, "utf8");

describe("crowding diet", () => {
  it("templates: one heading, one lede, cards first; one footer row", () => {
    const page = read("src/app/templates/page.tsx");
    expect(page).not.toContain("Invitation masterpieces");
    expect(page).not.toContain("تحف الدعوات");
    expect(page.match(/aria-label=\{dict\.menuMore\}/g)?.length).toBe(1);
  });

  it("studio: gold is the step, not every label; floating preview is quiet", () => {
    const client = read("src/components/studio/StudioClient.tsx");
    // Field labels are muted eyebrows; only numbered steps keep gold.
    const goldLabels = client.match(/className="eyebrow eyebrow-gold">\{dict\.(editorNames|eventDate|editorMapPlace|inviteText|editorCoverPhoto|filmProgramme)/g) ?? [];
    expect(goldLabels.length).toBe(0);
    const tap = client.slice(client.indexOf("data-studio-preview-tap"));
    expect(tap.slice(0, 400)).not.toContain("btn-gold");
  });

  it("home signed-out: no duplicate anchor chips, no search over nothing owned", () => {
    const page = read("src/app/home/page.tsx");
    const signedOut = page.slice(0, page.indexOf("SignedInHome"));
    expect(signedOut).not.toContain("signedIn={false}");
    expect(signedOut).not.toContain('href: "#start"');
    // Simplify1: palette deleted; no search over anything, signed
    // in or out — own occasions are listed on the page itself.
    expect(page).not.toContain("HomeCommandPalette");
  });

  it("landing: demo explained once, not above and below the artefact", () => {
    const page = read("src/app/page.tsx");
    const artefact = read("src/components/design/TwoFaceArtefact.tsx");
    expect(artefact.split("data-demo-explained").length - 1).toBe(1); // Design40 caption in artefact
    expect(page).not.toContain("data-demo-explained");
    expect(page).not.toContain("dict.heroDemoWhat");
  });

  it("help: title is the where-am-I; no breadcrumb repeating it", () => {
    const page = read("src/app/help/page.tsx");
    expect(page).not.toContain("data-where-am-i");
    expect(page).toContain("PlatformMap");
    expect(page).toContain("data-help-journey");
  });

  it("event card: gold only for publish; open/duplicate/report quiet", () => {
    const card = read("src/app/home/EventCard.tsx");
    const open = card.slice(card.indexOf("Crowding diet: gold is Today"), card.indexOf("dict.homeOpen"));
    expect(open).not.toContain("btn-gold");
    expect(card).toContain("data-publish-draft");
  });

  it("constants: mascot nameless, no internal copy added", () => {
    for (const f of ["src/app/page.tsx", "src/app/templates/page.tsx", "src/app/help/page.tsx"]) {
      expect(read(f)).not.toMatch(/no QR|flag off|feature flag/i);
    }
  });
});
