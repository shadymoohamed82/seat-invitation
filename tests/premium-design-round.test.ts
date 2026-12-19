import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("premium design round (2026-12-14)", () => {
  it("landing + persona doors: token pairs only, no raw hex / opacity text", () => {
    // Simplify1: PersonaCards deleted from this surface list.
    for (const f of ["src/app/page.tsx", "src/app/templates/page.tsx"]) {
      const s = read(f);
      expect(s, f).not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(s, f).not.toContain("opacity-");
    }
  });
  it("persona doors are an editorial index, not card soup", () => {
    // Simplify1: PersonaCards deleted; persona world panel is the
    // editorial surface now.
    const s = read("src/app/templates/PersonaWorld.tsx");
    expect(s).toContain("data-persona-world");
  });
  it("landing masthead uses the display variant", () => {
    // Leap (2026-12-17): split hero, display-promise on the h1
    // itself; HostHeader keeps the variant for other surfaces.
    const page = read("src/app/page.tsx");
    expect(page).toContain('<h1 className="display-promise');
    expect(page).toContain("copy.promise");
    expect(read("src/components/HostHeader.tsx")).toContain("display-promise");
  });
  it("invitation curtain stripes retired; paper frame + contrast gold", () => {
    expect(read("src/app/night-unfolds.css")).not.toContain("repeating-linear-gradient");
    const invite = read("src/components/invite/InviteScreen.tsx");
    expect(invite).toContain("eyebrowGold(theme)");
    expect(invite).not.toContain('className="eyebrow" style={{ color: theme.gold }}');
  });
});
