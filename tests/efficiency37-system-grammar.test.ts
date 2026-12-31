/**
 * Efficiency37 Lane E — one system grammar, no patch layers.
 * Characterisation of the shared contract every surface inherits:
 * one bare focus rule, one selection, focus never obscured by
 * sticky chrome or the teddy (WCAG 2.4.11), 44px skip link, one
 * definition site per shared primitive, docs/comments naming the
 * CURRENT identity (sky/night + vivid, Montserrat/Cairo) — never
 * the retired gold/Inter system a new engineer would rebuild.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const globals = read("src/app/globals.css");
const identity = read("src/app/identity.css");
const tokens = read("src/app/tokens.css");
const layers = globals + "\n" + identity;

/** Bare (unscoped) rule count for a selector across both rule layers. */
function bareCount(selector: string): number {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (layers.match(new RegExp(`^${esc}\\s*\\{`, "gm")) ?? []).length;
}

describe("one definition site per shared primitive", () => {
  it.each([":focus-visible", "::selection", ".skeleton", ".eyebrow"])(
    "%s is defined bare exactly once across globals+identity",
    (sel) => expect(bareCount(sel)).toBe(1),
  );

  it("selection speaks vivid identity, never the Christmas edition", () => {
    const block = layers.match(/^::selection\s*\{[^}]*\}/m)?.[0] ?? "";
    expect(block).toContain("--vivid");
    expect(block).not.toMatch(/xmas|foil/);
  });

  it("focus ring is the token pair with offset, in one place", () => {
    const block = layers.match(/^:focus-visible\s*\{[^}]*\}/m)?.[0] ?? "";
    expect(block).toContain("var(--focus-width)");
    expect(block).toContain("var(--focus-offset)");
  });
});

describe("focus is never obscured (WCAG 2.4.11)", () => {
  it("scroll padding clears sticky chrome above and the teddy below, all widths", () => {
    // Top: at least a 44px control + breathing room under any sticky bar.
    expect(globals).toMatch(/html\s*\{[^}]*scroll-padding-top:\s*calc\(var\(--control-min-h\)/);
    // Bottom: teddy safe area applies on desktop too, not only <=1023px.
    const bottom = globals.match(/scroll-padding-bottom:[^;]+;/g) ?? [];
    expect(bottom.some((r) => r.includes("--ai-icon-safe-area"))).toBe(true);
  });

  it("skip link is a full 44px target", () => {
    const block = identity.match(/^\.skip-link\s*\{[^}]*\}/m)?.[0] ?? "";
    expect(block).toContain("min-height: var(--control-min-h)");
  });
});

describe("quiet action target", () => {
  it("quiet-link owns 44px in the components layer + readable disabled", () => {
    expect(globals).toMatch(/\.quiet-link \{[^}]*min-height: var\(--control-min-h\)/);
    expect(globals).toContain(".quiet-link:disabled");
  });
});

describe("docs and comments name the current identity", () => {
  it("DESIGN.md header carries no retired gold/Inter claim as current", () => {
    const head = read("DESIGN.md").slice(0, 6000);
    expect(head).not.toContain("one gold landing step");
    expect(head).not.toContain("Inter/Plex Arabic");
    expect(head).toContain("Montserrat");
    expect(head).toContain("vivid");
  });

  it("globals header names Montserrat/Cairo and the vivid primary", () => {
    const head = globals.slice(0, 9000);
    expect(head).not.toContain("FILLED gold");
    expect(head).not.toContain("Inter (UI sans)");
    expect(head).toContain("Montserrat");
  });

  it("tokens 60-30-10 names vivid as the 10, not gold", () => {
    expect(tokens.slice(0, 2000)).not.toContain("10 = gold accent");
  });
});

describe("shared feedback primitives announce correctly", () => {
  it("CopyButton live region is a status node, not the button itself", () => {
    const ui = read("src/components/ui.tsx");
    const copy = ui.slice(ui.indexOf("export function CopyButton"), ui.indexOf("HOLD_TOTAL_SECONDS"));
    expect(copy).not.toMatch(/<button[^>]*aria-live/);
    expect(copy).toContain('role="status"');
  });

  it("ErrorSummary refocuses on a new error set, not only a new count", () => {
    const fe = read("src/components/shared/field-error.tsx");
    expect(fe).not.toContain("[errors.length]");
  });
});
