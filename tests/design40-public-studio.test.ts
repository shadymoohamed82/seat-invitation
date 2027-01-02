import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const OWNED = [
  "src/app/page.tsx",
  "src/app/templates/page.tsx",
  "src/app/templates/PersonaWorld.tsx",
  "src/app/pricing/page.tsx",
  "src/app/solutions/page.tsx",
  "src/app/solutions/SolutionView.tsx",
  "src/app/solutions/egypt/page.tsx",
  "src/app/help/page.tsx",
  "src/app/home/HomeSignInForm.tsx",
  "src/app/studio/page.tsx",
  "src/components/templates/TemplateLiveCard.tsx",
  "src/components/studio/StudioClient.tsx",
  "src/components/studio/StudioStep.tsx",
  "src/components/studio/StudioConfirm.tsx",
  "src/components/studio/StudioShare.tsx",
  "src/components/studio/StudioShareCard.tsx",
  "src/components/studio/StudioChips.tsx",
  "src/components/studio/StudioDetails.tsx",
  "src/components/studio/StudioGuestTest.tsx",
];

/**
 * Design40 PUBLIC/STUDIO lane — one shape system contract.
 * Whole journey: stranger -> occasion -> editable sample ->
 * share surface; organizer -> solutions/pricing/auth. Owned
 * markup uses final names only; the lane-local stylesheet was
 * folded into globals.css at union and deleted (markup
 * unchanged). Backend/deferred untouched. */
describe("design40 public/studio shape system", () => {
  const globals = read("src/app/globals.css");
  const css = globals.slice(globals.indexOf("Design40 union fold"), globals.indexOf("[data-work-ground] {"));
  expect(css.length).toBeGreaterThan(1000);
  const owned = OWNED.map(read).join("\n");

  it("closed radii and type sets in the contract stylesheet", () => {
    const radii = [...css.matchAll(/border-radius:([^;}]+)/g)].map((m) => m[1].trim());
    for (const r of radii)
      expect(["12px", "14px", "20px", "24px", "999px", "999px 999px 20px 20px"]).toContain(r);
    const sizes = [...css.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
    for (const s of sizes) expect([44, 40, 28, 20, 17, 16, 14, 12]).toContain(s);
    expect(css).toContain("min-height:56px"); // header grammar
    expect(css).toContain("[data-public-nav] a[aria-current=\"page\"]"); // one nav row, vivid underline
    expect(read("src/app/tokens.css")).toContain("--sys-vivid: var(--vivid)"); // one vivid token, in the token home
    expect(css).toContain("@view-transition");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("no lying aliases or dead classes in owned markup", () => {
    for (const gone of [["btn","gold"].join("-"), ["chrome","card"].join("-"), ["chrome","btn","secondary"].join("-"), ["eyebrow","gold"].join("-"), "font-boldst", "landing-secondary-cta", "solution-world-open"])
      expect(owned, gone).not.toContain(gone);
    expect(owned).not.toMatch(/fontSize:\s*"/);
    expect(owned).toContain("btn-primary");
    expect(owned).toContain("btn-secondary");
    expect(owned).toContain("sys-card");
  });

  it("one vivid primary per owned screen; studio steps carry no buttons", () => {
    const pricing = read("src/app/pricing/page.tsx");
    expect(pricing.split("btn-primary").length - 1).toBe(1);
    const confirm = read("src/components/studio/StudioConfirm.tsx");
    // sign-in OR publish branch renders one primary, never both
    expect(confirm).toContain("signInHref ?");
    const step = read("src/components/studio/StudioStep.tsx");
    // Product41: Next-button surface deleted; step summaries
    // carry no button classes at all.
    expect(step).not.toContain("btn-primary");
    expect(step).not.toContain("btn-secondary");
  });

  it("kill blank canvas: intent picker + editable sample + share card truth", () => {
    const client = read("src/components/studio/StudioClient.tsx");
    expect(client).toContain("StudioWorldPicker");
    expect(client).toContain("StudioPreviewColumn");
    expect(client).toContain("loadExample");
    expect(client).toContain("StudioShareCard");
    const share = read("src/components/studio/StudioShare.tsx");
    expect(share).toContain("share.whatsappHref");
    expect(share).toContain("StudioShareCard");
    // nothing auto-sends: host taps WhatsApp/copy themselves
    expect(share).not.toContain("fetch(");
  });

  it("studio focus mode and teddy corner are layout-reserved", () => {
    expect(css).toContain('body:has([data-sys="studio"]) .wayfinding-links{display:none}');
    expect(globals).toContain("padding-inline-end: 76px"); // teddy corner reserved in wayfinding bar
    // Defects42: the dead hide-layer is deleted; identity.css is
    // the one definition site that shows the satellites.
    expect(css).not.toContain('[data-sys="landing"] .night-card,[data-sys="landing"] .scene-chip');
    expect(read("src/app/identity.css")).toContain(".p41-hero .night-card { display: block;");
  });
});
