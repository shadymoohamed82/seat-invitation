import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const exists = (p: string) => fs.existsSync(path.join(process.cwd(), p));
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Product41 Lane A delete-first: landing = one promise, one live
 * scene, three doors, footer. How-it-works, trust chips, the
 * duplicated worlds/persona showcase and the utilities wrapper
 * layer are deleted, not overlaid; the nothing-sent and
 * guest-no-account promises live once in the hero subline.
 * Templates = full worlds gallery; halls is one layer (no band,
 * no Reveal, no second persona panel), no anchor-nav duplicate.
 */
describe("product41 lane A delete-first: landing", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const header = read("src/components/design/PublicHeader.tsx");
  const css = read("src/app/identity.css");

  it("three persona doors, each its own entrance, invitations first", () => {
    expect(count(page, "data-entrance=")).toBe(3);
    for (const door of ["invitations", "organizing", "company-venue"])
      expect(page).toContain(`data-entrance="${door}"`);
    expect(page.indexOf('data-entrance="invitations"')).toBeLessThan(
      page.indexOf('data-entrance="organizing"'),
    );
    expect(page.indexOf('data-entrance="organizing"')).toBeLessThan(
      page.indexOf('data-entrance="company-venue"'),
    );
  });

  it("deleted sections stay deleted: no how-it-works, trust chips, worlds strip, utilities layer", () => {
    for (const gone of [
      "data-how-it-works",
      "p41-trust",
      "data-worlds-strip",
      "p41-world-tile",
      "p41-utilities",
      "stepsLabel",
      "worldsTitle",
      "launchCatalogue",
    ])
      expect(page, gone).not.toContain(gone);
    for (const gone of [".p41-trust", ".p41-worlds", ".p41-steps", ".p41-utilities"])
      expect(css, gone).not.toContain(gone);
  });

  it("old shape/celebration layers replaced, not overlaid", () => {
    for (const gone of ["shape-shell", "shape-hero", "shape-doors", "scene-panel", "celebration"])
      expect(page, gone).not.toContain(gone);
    expect(css.match(/^\.p41-hero \{/gm)).toHaveLength(1);
    expect(css).not.toContain("screenshot read");
  });

  it("promises survive once, in the subline, EN+AR", () => {
    expect(count(page, "nothing is ever sent for you")).toBe(1);
    expect(count(page, "مفيش حاجة بتتبعت مكانك")).toBe(1);
    expect(page).toContain("Guests need no account");
    expect(page).toContain("الضيوف من غير حساب");
  });

  it("guest/door utilities remain reachable from the footer, not entrances", () => {
    expect(page).toContain("data-utility-guest");
    expect(page).toContain("data-utility-door");
    expect(page.indexOf("data-utility-guest")).toBeGreaterThan(
      page.indexOf("data-entrances"),
    );
  });

  it("no duplicated tap line; organizer face is a safe rectangle", () => {
    expect(page).not.toContain("tapLine");
    expect(count(page + artefact, "data-landing-sample")).toBe(1);
    expect(artefact).toContain("data-organizer-proof");
    expect(artefact).not.toContain("rounded-t-[999px]");
  });

  it("theme toggle visible on phones; hero never reveal-hidden", () => {
    expect(header).not.toContain("hidden min-[641px]:contents");
    expect(header).toContain("<ThemeToggle />");
    expect(page).not.toContain("Reveal");
    for (const surface of ["hall", "door", "rsvp"])
      expect(artefact).toContain(`data-surface="${surface}"`);
    // Defects42: duplicate seat chip deleted — it covered the date.
    expect(artefact).not.toContain('data-surface="seat"');
  });

  it("dead design file and its CSS are gone", () => {
    expect(exists("src/components/design/EditionRibbon.tsx")).toBe(false);
    expect(css).not.toContain(".edition-ribbon");
    expect(css).not.toContain(".edition-mark");
  });
});

describe("product41 lane A delete-first: templates", () => {
  const page = read("src/app/templates/page.tsx");
  const card = read("src/components/templates/TemplateLiveCard.tsx");
  const css = read("src/app/identity.css");

  it("no anchor-nav duplicate, no orphan card anchors", () => {
    expect(page).not.toContain("data-occasion-nav");
    expect(css).not.toContain(".p41-occasion-nav");
    expect(card).not.toContain("id={`world-");
  });

  it("halls is one layer: no band, no Reveal, no second persona panel", () => {
    expect(page).not.toContain("ds-band");
    expect(page).not.toContain("Reveal");
    expect(page).toContain('persona !== null && persona !== "halls"');
    expect(count(page, "world-panel-halls")).toBe(1);
  });

  it("each world opens the real invitation as a guest, no account wall", () => {
    expect(card).toContain("data-template-live={entry.key}");
    expect(card).toContain('data-world-action="guest"');
    expect(page).toContain("no account");
    expect(page).toContain("من غير حساب");
    expect(css).toContain(".p41-world");
  });
});
