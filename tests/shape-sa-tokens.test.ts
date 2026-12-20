/**
 * S-A tokens (2026-12-20, Shady harmony direction): ONE harmonious
 * system — 3 CSS layers (tokens / base+components / identity),
 * per-world palettes with measured 60-30-10 and AA semantic pairs,
 * gold as ONE accent only where persona-true (wedding/graduation/
 * door-night/organizer-bronze), never a palette prison.
 * Guest invitation is the protected standard: this slice changes
 * layer structure + token scopes, not guest copy or ritual.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Parse [data-palette="x"] { --world-60: #..; ... } scopes. */
function paletteScopes(css: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  const re = /\[data-palette="([a-z-]+)"\]\s*\{([^}]*)\}/g;
  for (const m of css.matchAll(re)) {
    const vars: Record<string, string> = {};
    for (const v of m[2].matchAll(/(--world-[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) {
      vars[v[1]] = v[2].toLowerCase();
    }
    out[m[1]] = vars;
  }
  return out;
}

const WORLDS = ["wedding", "engagement", "birthday", "graduation", "organizer", "door"];

describe("S-A: three CSS layers, one system", () => {
  it("src/app holds exactly tokens / globals (base+components) / identity", () => {
    const css = readdirSync(join(root, "src/app")).filter((f) => f.endsWith(".css")).sort();
    expect(css).toEqual(["globals.css", "identity.css", "tokens.css"]);
  });

  it("layout imports exactly the three layers, tokens first", () => {
    const layout = read("src/app/layout.tsx");
    const imports = [...layout.matchAll(/import "\.\/([a-z-]+\.css)"/g)].map((m) => m[1]);
    expect(imports).toEqual(["tokens.css", "globals.css", "identity.css"]);
  });

  it("no raw hex outside tokens.css (comments stripped; utility selector exempt)", () => {
    for (const f of ["src/app/globals.css", "src/app/identity.css"]) {
      const css = read(f)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split(String.raw`.bg-\[\#FAF6EF\]`).join(".bg-arbitrary");
      expect(css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], f).toEqual([]);
    }
  });
});

describe("S-A: per-world palettes, measured 60-30-10, AA pairs", () => {
  const scopes = paletteScopes(read("src/app/tokens.css"));

  it("every launch/persona world has a palette scope", () => {
    for (const w of WORLDS) expect(scopes[w], w).toBeTruthy();
  });

  it("each scope declares 60 ground / 30 ink / 10 accent + muted/soft/on-accent", () => {
    for (const w of WORLDS) {
      for (const v of ["--world-60", "--world-30", "--world-10", "--world-muted", "--world-soft", "--world-on-accent"]) {
        expect(scopes[w][v], `${w} ${v}`).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it("semantic pairs pass WCAG AA 4.5:1 in every world", () => {
    for (const w of WORLDS) {
      const s = scopes[w];
      expect(contrast(s["--world-30"], s["--world-60"]), `${w} ink/ground`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(s["--world-muted"], s["--world-60"]), `${w} muted/ground`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(s["--world-10"], s["--world-60"]), `${w} accent/ground`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(s["--world-on-accent"], s["--world-10"]), `${w} on-accent/accent`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(s["--world-30"], s["--world-soft"]), `${w} ink/soft`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("occasion scopes mirror occasion-worlds palettes (no drift, one truth)", () => {
    for (const w of ["wedding", "engagement", "birthday", "graduation"] as const) {
      const p = OCCASION_WORLDS[w].palette;
      expect(scopes[w]["--world-60"]).toBe(p.ground.toLowerCase());
      expect(scopes[w]["--world-30"]).toBe(p.ink.toLowerCase());
      expect(scopes[w]["--world-muted"]).toBe(p.muted.toLowerCase());
      expect(scopes[w]["--world-10"]).toBe(p.accent.toLowerCase());
      expect(scopes[w]["--world-soft"]).toBe(p.soft.toLowerCase());
    }
  });

  it("gold is one accent where persona-true, not a prison", () => {
    // engagement = copper, birthday = terracotta: neither is a gold hex
    const golds = ["#c9a227", "#8a651f", "#8a6d1b", "#d9b84a"];
    expect(golds).not.toContain(scopes.engagement["--world-10"]);
    expect(golds).not.toContain(scopes.birthday["--world-10"]);
    // distinct accent per world — no one-colour system
    const accents = WORLDS.map((w) => scopes[w]["--world-10"]);
    expect(new Set(accents).size).toBeGreaterThanOrEqual(5);
  });

  it("identity bridges palette scopes to the existing --w-* world classes", () => {
    const identity = read("src/app/identity.css");
    expect(identity).toContain("[data-palette]");
    expect(identity).toContain("--w-ground: var(--world-60)");
    expect(identity).toContain("--w-accent: var(--world-10)");
  });
});
