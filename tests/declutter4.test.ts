import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Declutter round 4 (2026-12-19): persona gallery cards first,
 * dashboard exceptions above the phone fold, seeded-home quiet
 * clear state + gold diet. Subtraction/reorder only, existing
 * words, guest surfaces untouched, pill/spine untouched.
 */
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("declutter4 gallery persona: previews carry the choice", () => {
  const page = read("src/app/templates/page.tsx");
  it("invitation shelf renders before the persona world panel", () => {
    expect(page.indexOf("gallery-shelf")).toBeGreaterThan(-1);
    expect(page.indexOf("gallery-shelf")).toBeLessThan(
      page.indexOf("<PersonaWorld"),
    );
  });
  it("persona masthead drops the prose subline (panel carries who/ritual)", () => {
    // Masthead inlined since declutter4: the galleryWhat lede
    // renders only with NO active persona — same subtraction,
    // now structural (no subline prop to pass prose through).
    expect(page).toContain("{!active && <p className=\"sys-body sys-muted mt-3 max-w-xl\">{GALLERY_COPY[lang].what}</p>}");
    expect(page).toContain("active ? dict[active.titleKey] : GALLERY_COPY[lang].title");
    expect(page).not.toContain("subline=");
  });
  it("no duplicate photo: band only where no invitation card carries it", () => {
    // Delete pass (Shady 17:59): band + card showed the same room
    // twice in one fold. Cards carry the photo; halls keeps band.
    expect(page).toContain('active.id === "halls"');
    expect(page).not.toContain("ds-band-compact");
  });
});

describe("declutter4 dashboard: exceptions above the phone fold", () => {
  it("demo steps stay visible in one scroll row, honesty lines kept", () => {
    const banner = read("src/components/DemoBanner.tsx");
    expect(banner).toContain("data-demo-try-steps");
    expect(banner).toContain("dict.demoBanner");
    expect(banner).not.toContain("demoBannerBody"); // reset stated once; dead key deleted
    expect(read("src/lib/i18n/en.ts")).not.toContain("demoBannerBody");
    expect(read("src/lib/i18n/ar.ts")).not.toContain("demoBannerBody");
    expect(banner).toContain("flex-nowrap");
    expect(banner).toContain("overflow-x-auto");
  });
  it("header is a slim bar: no pills, one quiet More", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).not.toContain("PersonaPhoto");
    expect(header).not.toContain("flex-nowrap");
    expect(header).toContain("min-h-11");
  });
});

describe("declutter4 seeded home: quiet clear state, gold diet", () => {
  it("nothing-needs-you is a quiet line, not a card", () => {
    const needs = read("src/app/home/HomeNeedsYou.tsx");
    expect(needs).toContain('data-home-needs={items.length > 0 ? "open" : "clear"}');
    // Design42 S5: never a card — hairline rows, max 3 shown.
    expect(needs).not.toContain('className="card');
    expect(needs).not.toContain("card-admin");
    expect(needs).toContain("items.slice(0, 3)");
  });
  it("profile setup/edit is bordered, hero keeps the gold next step", () => {
    const profile = read("src/app/home/HomeProfile.tsx");
    expect(profile).not.toContain("btn-primary");
    expect(profile).toContain("/home/profile");
  });
});
