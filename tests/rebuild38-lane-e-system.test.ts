/** Rebuild38 Lane E: stacking scale, state safeguards, route-state
 * inventory, i18n parity, and the journey measurement harness.
 * System/shared only — no page lane, no backend, no PASS claim. */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { JOURNEYS, scoreJourney, summarise } from "../scripts/journey-measure.mjs";
import { en } from "../src/lib/i18n/en";
import { ar } from "../src/lib/i18n/ar";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = read("src/app/tokens.css");
const globals = read("src/app/globals.css");
const identity = read("src/app/identity.css");

describe("lane E stacking scale", () => {
  it("names the exact pre-existing stacking order", () => {
    for (const [name, value] of [
      ["--z-sticky", "40"], ["--z-overlay", "59"], ["--z-panel", "60"],
      ["--z-panel-raised", "61"], ["--z-nav-mobile", "65"],
      ["--z-menu", "70"], ["--z-skip", "100"],
    ] as const) expect(tokens).toContain(`${name}: ${value};`);
    expect(tokens).toContain("--target-min: var(--touch-min);");
  });
  it("rule layers carry no magic z-index >= 40 (local art 0-4 stays)", () => {
    for (const css of [globals, identity]) {
      const magic = [...strip(css).matchAll(/z-index:\s*(\d+)/g)]
        .map((m) => Number(m[1])).filter((n) => n >= 40);
      expect(magic).toEqual([]);
    }
  });
});

describe("lane E state safeguards", () => {
  it("states survive forced-colors and long host-typed words", () => {
    expect(identity).toContain("@media (forced-colors: active)");
    expect(identity).toContain(".state-notice, .field-error { overflow-wrap: anywhere; }");
    expect(identity).toContain("prefers-reduced-transparency");
    expect(identity).toContain("outline-color: Highlight");
  });
  it("reduced-motion collapse still ends at the final state", () => {
    expect(tokens).toContain("--motion-staged: 120ms");
    expect(identity).toContain(".state-notice { animation: none; }");
  });
});

describe("lane E route/state inventory", () => {
  it("every rendered page has a loading state; redirects are the named exceptions", () => {
    const app = join(root, "src/app");
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) walk(join(dir, e.name));
        else if (e.name === "page.tsx") pages.push(join(dir, e.name));
      }
    };
    walk(app);
    expect(pages.length).toBe(38);
    const redirectOnly = new Set(["agent", "agent/approvals", "automation", "checkin", "events", "halls", "invite"]);
    for (const page of pages) {
      const rel = page.slice(app.length + 1).replace(/\/page\.tsx$/, "").replace(/^page\.tsx$/, "");
      if (redirectOnly.has(rel)) {
        expect(readFileSync(page, "utf8"), rel).toMatch(/redirect\(|permanentRedirect\(/);
      } else {
        expect(existsSync(join(page, "..", "loading.tsx")), rel || "/").toBe(true);
      }
    }
  });
});

describe("lane E words", () => {
  it("EN/AR dictionaries keep key parity and no empty strings", () => {
    const walk = (o: unknown, prefix = "", out: string[] = []): string[] => {
      if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) walk(v, `${prefix}${k}.`, out);
      else out.push(prefix.slice(0, -1));
      return out;
    };
    expect(walk(ar).sort()).toEqual(walk(en).sort());
    const flat = (o: unknown): string[] => o && typeof o === "object"
      ? Object.values(o).flatMap(flat) : [String(o)];
    for (const dict of [en, ar]) for (const v of flat(dict)) expect(v.trim().length).toBeGreaterThan(0);
  });
});

describe("lane E journey harness", () => {
  it("scores steps/time/errors/overflow against budgets, never fakes a pass", () => {
    const j = JOURNEYS[0];
    expect(scoreJourney(j, { steps: 2, ms: 100, errors: 0, overflowPx: 0 }).ok).toBe(true);
    const bad = scoreJourney(j, { steps: 9, ms: 99999, errors: 2, overflowPx: 12 });
    expect(bad.ok).toBe(false);
    expect(bad.failures).toHaveLength(4);
    expect(summarise([bad])).toMatchObject({ journeys: 1, ok: 0, totalErrors: 2, maxSteps: 9 });
    // Persona coverage: stranger, guest, organizer and door all measured.
    expect(new Set(JOURNEYS.map((x: { persona: string }) => x.persona)))
      .toEqual(new Set(["stranger", "guest", "organizer", "door"]));
  });
});
