import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

/** Design40 guest lane: invitation owns first screen, one 56 pill,
 * worlds distinct composition, confirm stays in world. */
describe("design40 guest worlds", () => {
  it("sample: slim bar, invitation first, no masthead above art", () => {
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page).toContain("data-sample-honesty");
    expect(page).toContain('"--guest-top": "3.5rem"');
    expect(page).not.toContain("<PublicHeader");
    expect(page.indexOf("data-sample-honesty")).toBeLessThan(page.indexOf("<SamplePreview"));
    expect(page.indexOf("<SamplePreview")).toBeLessThan(page.indexOf("data-template-journey"));
  });
  it("wedding worlds: letter/stage/horizon compositions, 56 pill", () => {
    const css = read("src/components/invite/wedding-ceremony.module.css");
    expect(css).toContain("min-height: calc(100dvh - var(--guest-top, 7.5rem))");
    expect(css).toContain(".worldLinen .sealedCard [data-part=\"seal\"]");
    // Delete-first: scene replaces rose-arch/horizon layers.
    expect(css).not.toContain("roseArch");
    expect(css).not.toContain("duskHorizon");
    expect(css).toContain(".sceneArch");
    expect(css).toContain(".sceneFoot");
    expect(css).toContain(".sealedCard .tapPill { margin-top: 1.5rem; }"); // Product41 void fix: pill follows content
    const env = read("src/components/invite/WeddingSealedEnvelope.tsx");
    expect(env).toContain('world === "linen"');
    expect(env).toContain("mt-4 w-full text-center");
  });
  it("occasions: real ribbon, poster, certificate; no ticket/plaque", () => {
    const motif = read("src/components/invite/OccasionMotif.tsx");
    expect(motif).toContain('data-part="ribbon"');
        // Product41 stronger: certificate folio fold + date stamp.
    expect(motif).toContain("styles.folioFold");
    expect(motif).toContain("styles.dateStamp");
    expect(motif).not.toContain("world.ticket");
    expect(motif).not.toContain("world.plaque");
    const occ = read("src/components/invite/OccasionCeremony.tsx");
    expect(occ).toContain("min-h-14 w-full");
    expect(occ).not.toContain("worldStyles.ticket");
    expect(occ).not.toContain("worldStyles.plaque");
  });
  it("confirm stays in world, no vivid inside art journey", () => {
    const confirm = read("src/components/invite/ConfirmStep.tsx");
    expect(confirm).toContain("data-confirm-world");
    expect(confirm).toContain("background: theme.surface");
    expect(confirm).not.toContain("var(--vivid)");
    const entry = read("src/components/invite/EntryCard.tsx");
    expect(entry).not.toContain("var(--vivid)");
  });
  it("sample next is one sticky 56 pill", () => {
    const preview = read("src/components/templates/SamplePreview.tsx");
    expect(preview).toContain("data-sample-next-bar");
    expect(preview).toContain("min-h-14 flex-1 rounded-full");
    expect(preview).not.toContain("px-4 pb-10 pt-6");
  });
});
