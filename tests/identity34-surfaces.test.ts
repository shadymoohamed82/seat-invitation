/**
 * Identity34 surfaces — audited drift fixed at the shared layer:
 * bold display weight everywhere (identity.css had 500 over
 * globals 900), one page-title scale (pricing/sample inline
 * clamp merged), platform headings extrabold (templates/sample),
 * CTA tracking drift off home primaries, door/hall helper text
 * on the proven chrome-ink-2 token (never opacity-as-ink), the
 * three rendered routes that had no loading shape, trust/sample
 * skeletons carrying their real public header, and the
 * .btn-primary alias (renaming .btn-primary wholesale is not
 * F15-safe: 295 hits, tests pin the class; new code uses the
 * true name, both share one treatment).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("identity34 surfaces", () => {
  it("display type is bold on every surface, one page scale", () => {
    const identity = read("src/app/identity.css");
    expect(identity).toContain(".display-promise { font-optical-sizing: auto; font-weight: 800; }");
    expect(identity).not.toContain("font-weight: 500; }");
    const globals = read("src/app/globals.css");
    expect(globals).toContain(".display-page { font-size: clamp(2.2rem, 6vw, 3.6rem); }");
    for (const p of ["src/app/pricing/page.tsx", "src/app/templates/sample/[key]/page.tsx"]) {
      const src = read(p);
      expect(src).toContain("display-promise display-page");
      expect(src).not.toContain('fontSize: "clamp(2.2rem,6vw,3.6rem)"');
    }
  });

  it("templates/sample platform headings are extrabold, not serif-600", () => {
    for (const p of [
      "src/app/templates/PersonaWorld.tsx",
      "src/app/templates/page.tsx",
      "src/app/templates/sample/[key]/page.tsx",
    ]) {
      expect(read(p)).not.toContain("font-serif");
    }
    expect(read("src/app/templates/PersonaWorld.tsx")).toContain("font-extrabold tracking-tight");
  });

  it("home primaries carry no tracking drift; btn-primary aliases btn-primary", () => {
    for (const p of [
      "src/app/home/EventCard.tsx", "src/app/home/HomeSignInForm.tsx",
      "src/app/home/TodayHero.tsx", "src/app/home/page.tsx",
      "src/app/home/profile/ProfileEditor.tsx",
      "src/app/home/profile/ProfileIdentitySections.tsx",
    ]) {
      expect(read(p)).not.toContain("font-bold tracking-wide");
    }
    const globals = read("src/app/globals.css");
    expect(globals).toContain(".btn-primary {");
    expect(globals).toContain(".btn-primary:hover:not(:disabled)");
    expect(globals).toContain(".btn-primary:active:not(:disabled)");
  });

  it("door/hall helper text uses proven ink, not opacity", () => {
    for (const p of [
      "src/features/door/door-picker.tsx",
      "src/components/door/door-shell.tsx",
      "src/components/door/door-guest-sections.tsx",
      "src/app/halls/new/HallBuilder.tsx",
      "src/app/halls/new/page.tsx",
    ]) {
      const src = read(p);
      expect(src).not.toMatch(/text-sm[^"]*opacity-(70|75|80)/);
      expect(src).toContain("chrome-ink-2");
    }
  });

  it("every rendered route has a shaped loading; headers in skeletons", () => {
    for (const [route, variant] of [
      ["src/app/invite/recover/loading.tsx", "recover"],
      ["src/app/events/[id]/open/loading.tsx", "open"],
      ["src/app/events/[id]/guest-view/loading.tsx", "guest-view"],
    ] as const) {
      expect(existsSync(join(process.cwd(), route))).toBe(true);
      expect(read(route)).toContain(`variant="${variant}"`);
    }
    const skel = read("src/components/shared/RouteSkeleton.tsx");
    for (const v of ['"recover"', '"open"', '"guest-view"']) expect(skel).toContain(v);
    // trust + sample skeletons carry the public header shape
    expect(skel.split("PublicHeaderSkeleton").length - 1).toBeGreaterThanOrEqual(5);
  });
});
