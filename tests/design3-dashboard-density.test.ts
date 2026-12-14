/**
 * Design3 slice 1 — dashboard density + SaaS host interior.
 * Behaviour pins: wide shell, KPI share math (honest, derived),
 * masthead imagery host-only, motion reduced-motion safe,
 * EN/AR purity for new keys, guest/door never see the layer.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { statSharePct } from "@/components/dashboard/StatsSection";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

describe("KPI share math (derived from real stats, never invented)", () => {
  it("share of invited, clamped, zero-safe", () => {
    expect(statSharePct(8, 12)).toBe(67);
    expect(statSharePct(12, 12)).toBe(100);
    expect(statSharePct(0, 12)).toBe(0);
    expect(statSharePct(5, 0)).toBe(0);
    expect(statSharePct(20, 12)).toBe(100);
    expect(statSharePct(-1, 12)).toBe(0);
  });
});

describe("dashboard density shell", () => {
  const dash = read("src/components/Dashboard.tsx");
  const css = read("src/app/design-system.css");
  it("wide host shell replaces the 46rem ribbon", () => {
    expect(dash).toContain("host-shell");
    expect(dash).not.toContain("max-w-[46rem]");
    expect(css).toMatch(/\.host-shell\s*\{[^}]*max-width:\s*72rem/);
  });
  it("viz and attendance sit in a two-column tonight grid on lg", () => {
    expect(css).toMatch(/\.host-tonight-grid/);
    expect(css).toMatch(/@media \(min-width: 1024px\)[\s\S]*?host-tonight-grid/);
  });
  it("motion is transform/opacity and off under reduced-motion", () => {
    const slice = css.slice(css.indexOf("Design3 slice 1"));
    expect(slice).toContain("prefers-reduced-motion: reduce");
    expect(slice).not.toMatch(/transition:\s*(width|height|margin|padding|top|left)/);
  });
});

describe("masthead imagery depth, host-only", () => {
  const header = read("src/components/dashboard/DashboardHeader.tsx");
  it("persona photo panel in the dashboard masthead", () => {
    expect(header).toContain("PersonaPhoto");
    expect(header).toContain("host-masthead");
  });
  it("guest and door surfaces never mount dashboard/header/menu", () => {
    for (const p of [
      "src/app/invite/[token]/page.tsx",
      "src/app/door/page.tsx",
    ]) {
      const src = read(p);
      expect(src).not.toContain("DashboardHeader");
      expect(src).not.toContain("HostMenu");
      expect(src).not.toContain("host-masthead");
    }
  });
});

describe("i18n purity for new density copy", () => {
  it("share label exists in both dicts, scripts pure", () => {
    expect(en.statShareOfInvited).toMatch(/^[A-Za-z %{}·.,:;!?()'/-]+$/);
    expect(ar.statShareOfInvited).toMatch(/[\u0600-\u06FF]/);
    expect(ar.statShareOfInvited).not.toMatch(/[A-Za-z]/);
  });
});
