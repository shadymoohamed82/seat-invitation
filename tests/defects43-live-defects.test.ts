import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { localizedHref } from "@/lib/shared/public-lang";
import { formatCount } from "@/lib/i18n-core";

const read = (p: string) => readFileSync(p, "utf8");

describe("Defects43 live defects (delete/replace)", () => {
  it("organizer event links carry language; guest/door URLs untouched", () => {
    expect(localizedHref("/events/demo-meridian-labs-annual-dinner", "en"))
      .toBe("/events/demo-meridian-labs-annual-dinner?lang=en");
    expect(localizedHref("/events/demo-meridian-labs-annual-dinner/duplicate", "ar"))
      .toBe("/events/demo-meridian-labs-annual-dinner/duplicate?lang=ar");
    expect(localizedHref("/invite/secret-token", "en")).toBe("/invite/secret-token");
    expect(localizedHref("/door", "en")).toBe("/door");
    for (const f of [
      "src/app/page.tsx",
      "src/app/home/page.tsx",
      "src/app/events/[id]/open/page.tsx",
      "src/app/events/new/page.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toMatch(/(href|demoHref|demoDuplicateHref|organizerHref)=\{`\/events\//);
      expect(src, f).toContain("localizedHref(`/events/${");
    }
  });

  it("birthday numeral sits inside the photo, open pill clear of it", () => {
    const css = read("src/app/globals.css");
    const rule = css.match(/\.template-live\[data-world="numeral"\] \.world-numeral \{[^}]+\}/)?.[0] ?? "";
    expect(rule).not.toMatch(/bottom:\s*-/);
    const preview = read("src/components/templates/TemplateWorldPreview.tsx");
    expect(preview).toContain("bottom-3 start-3");
    expect(preview).not.toContain("bottom-3 end-3");
  });

  it("template start is a real pill button, never a cramped circle", () => {
    const css = read("src/app/globals.css");
    const rule = css.match(/\[data-sys\] \.p41-world \.template-start \{[^}]+\}/)?.[0] ?? "";
    expect(rule).toContain("display: inline-flex");
    expect(rule).toContain("padding:");
    expect(rule).toContain("min-height: 44px");
  });

  it("studio occasion description uses world ink, not washed muted", () => {
    const picker = read("src/components/studio/StudioWorldPicker.tsx");
    expect(picker).toContain("color: palette.ink");
    expect(picker).not.toContain("color: palette.muted");
  });

  it("landing organizer door art calms behind the words", () => {
    const css = read("src/app/identity.css");
    expect(css).toContain('.p41-door[data-palette="organizer"]::after');
    expect(css).toContain('.p41-door[data-palette="organizer"] .ds-photo { opacity: 0.32; }');
  });

  it("sticky/fixed bars reserve scroll room (WCAG 2.4.11)", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain("scroll-padding-bottom: calc(7.5rem + env(safe-area-inset-bottom))");
  });

  it("one numeral system per language; demo name one everywhere", () => {
    expect(formatCount(84, "ar")).toBe("٨٤");
    expect(formatCount(120, "en")).toBe("120");
    const page = read("src/app/page.tsx");
    expect(page).toContain("٨٤");
    expect(page).not.toContain("الردود 84");
    const stats = read("src/components/dashboard/StatsSection.tsx");
    expect(stats).toContain("formatCount(r.n, lang)");
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("demoEventName(event.id, event.name, lang)");
  });

  it("sealed cover never sits seal-less; skeleton reserves geometry", () => {
    const css = read("src/components/invite/wedding-ceremony.module.css");
    expect(css).not.toContain("100% { opacity: 0; transform: translateY(-22px)");
    const sample = read("src/components/templates/SamplePreview.tsx");
    expect(sample).toContain('aria-busy="true"');
    expect(sample).toContain("100dvh");
  });
});
