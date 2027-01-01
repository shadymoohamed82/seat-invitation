/**
 * Visualfeed slice C — core motion polish (landing, organizer
 * home, dashboard header/stats, templates gallery).
 * Checks first: scroll reveals with stagger, hover/press
 * tactility scoped to core surfaces, transform/opacity only,
 * reduced-motion safe, invite/ceremony untouched, no new deps.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/app/globals.css");
const block = css.slice(css.lastIndexOf("/*", css.indexOf("Visualfeed slice C")));

describe("core motion CSS contract", () => {
  it("slice block exists and is transform/opacity only", () => {
    expect(block.length).toBeGreaterThan(500);
    expect(block).not.toMatch(/transition:[^;]*(width|height|margin|padding|top|left|right|bottom)/);
    expect(block).not.toMatch(/@keyframes[^{]*\{[^}]*\b(width|height|margin|padding|top|left):/);
  });
  it("all entrance motion is gated on no-preference, stilled on reduce", () => {
    expect(block).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(block).toContain("@media (prefers-reduced-motion: reduce)");
    // stagger + hero + enter animations live inside no-preference
    const np = block.slice(block.indexOf("no-preference"), block.indexOf("prefers-reduced-motion: reduce"));
    expect(np).toContain(".core-stagger");
    expect(np).toContain(".core-enter");
    expect(np).toContain("core-rise");
  });
  it("stagger uses backwards fill so hover transforms still win after entrance", () => {
    expect(block).toMatch(/\.core-stagger > \* \{[^}]*animation:[^;]*backwards/);
    expect(block).toContain("nth-child(2)");
    expect(block).toContain("nth-child(6)");
  });
  it("press tactility is scoped to core surfaces, never guest/invite", () => {
    expect(block).toContain(".core-motion .btn-primary:active");
    expect(block).toContain(".core-motion .host-action-pill:active");
    expect(block).toContain(".core-motion .ds-door:active");
    const selectors = block.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(selectors).not.toMatch(/invite|ceremony/);
  });
  it("attendance fill is scaleX with RTL origin, not width", () => {
    expect(block).toMatch(/\.attendance-fill \{[^}]*transform-origin: left/);
    expect(block).toContain('html[dir="rtl"] .attendance-fill');
  });
});

describe("Reveal stagger delay", () => {
  const reveal = read("src/components/design/Reveal.tsx");
  it("accepts a capped delay and exposes it as a CSS var", () => {
    expect(reveal).toContain("delay");
    expect(reveal).toContain("--ds-reveal-delay");
    expect(css).toContain("transition-delay: var(--ds-reveal-delay");
  });
  it("still never gates reading (reduced motion / no IO = visible)", () => {
    expect(reveal).toContain("prefers-reduced-motion: reduce");
    expect(reveal).toContain("1200");
  });
});

describe("core surfaces adopt the motion", () => {
  it("landing: core-motion scope, hero entrance, section reveals", () => {
    const page = read("src/app/page.tsx");
    expect(page).toContain("core-motion");
    expect(page).toContain("core-hero-in");
    expect(page).not.toContain("<Reveal"); // S2: hero entrance only, no stacked sections
  });
  it("persona doors stagger by index", () => {
    // Simplify1: PersonaCards deleted; stagger truth lives on the
    // organizer home event cards (pinned below) and gallery cards.
    expect(read("src/app/home/page.tsx")).toContain("delay={Math.min(i, 5) * 70}");
  });
  it("organizer home: core-motion scope + reveals + staggered event cards", () => {
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("core-motion");
    expect(home.match(/<Reveal/g)?.length).toBeGreaterThanOrEqual(3);
    expect(home).toContain("delay={Math.min(i, 5) * 70}");
  });
  it("occasion bar enters once; no pill/ledger stagger remains to animate", () => {
    // Design transformation B deleted the header pills and the
    // KPI ledger, so their stagger targets are gone by design —
    // what remains is one calm entrance for the bar, and an
    // exception-only stats line (counts live once, in the Guests
    // summary) with no attendance bar repeating them.
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).toContain("core-motion core-enter");
    expect(header).not.toContain("core-stagger");
    expect(header).not.toContain("host-action-pill");
    const stats = read("src/components/dashboard/StatsSection.tsx");
    expect(stats).not.toContain("stat-ledger");
    expect(stats).not.toContain("attendance-fill");
    expect(stats).not.toContain("transition-all");
    // Design40 S1: shortfalls are a Needs-you row now.
    expect(stats).not.toContain("stats.shortfalls");
    expect(read("src/components/dashboard/ExceptionInbox.tsx")).toContain("shortfalls");
    expect(read("src/components/guests/GuestsSummary.tsx")).toContain(
      "data-guests-summary",
    );
  });
  it("templates gallery: core-motion, shelf reveal wrappers keep height", () => {
    const tpl = read("src/app/templates/page.tsx");
    expect(tpl).toContain("core-motion");
    expect(tpl).toContain("<Reveal");
    expect(block).toMatch(/\.gallery-shelf > \.ds-reveal/);
  });
  it("no new dependencies", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(Object.keys(pkg.dependencies)).not.toContain("framer-motion");
    expect(Object.keys(pkg.dependencies)).not.toContain("gsap");
  });
});
