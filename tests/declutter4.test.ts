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
    expect(page).toContain("subline={active ? undefined : dict.galleryWhat}");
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
    expect(banner).toContain("dict.demoBannerBody");
    expect(banner).toContain("flex-nowrap");
    expect(banner).toContain("overflow-x-auto");
  });
  it("header pills: Guests cut (bottom bar owns it), rest one row", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).not.toContain("dict.guests, Icon: Users");
    expect(header).toContain("flex-nowrap");
    expect(header).toContain("overflow-x-auto");
  });
});

describe("declutter4 seeded home: quiet clear state, gold diet", () => {
  it("nothing-needs-you is a quiet line, not a card", () => {
    const needs = read("src/app/home/HomeNeedsYou.tsx");
    expect(needs).toContain('data-home-needs={items.length > 0 ? "open" : "clear"}');
    // Card chrome only when items actually need the host.
    expect(needs).toContain('items.length > 0 ? "chrome-card');
  });
  it("profile setup/edit is bordered, hero keeps the gold next step", () => {
    const profile = read("src/app/home/HomeProfile.tsx");
    expect(profile).not.toContain("btn-gold");
    expect(profile).toContain("/home/profile");
  });
});
