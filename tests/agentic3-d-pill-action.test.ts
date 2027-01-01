/**
 * Agentic3-D — one secondary-action touch floor ("btn-secondary").
 * Gap proven in code before this slice: the gold primary had a
 * 44px floor (.btn-primary min-height in identity.css) but its paired
 * secondary actions did not — plain `rounded-full border` pills at
 * py-1/py-1.5/py-2 rendered ~28–36px tall beside a 44px primary
 * (ragged pairs, sub-44 targets on dashboard/guest/door/editor),
 * and .btn-secondary's unlayered border-radius:12px beat
 * the layered Tailwind rounded-full utility, so secondaries that
 * asked for a pill rendered 12px corners next to pill primaries.
 * Also: sample seat buttons 32px, home search-clear 36px, invite
 * scroll chevron 40px, banner dismiss ~28px.
 * Cannot prove: finger feel / layout at 390px on a real phone —
 * Shady's eyes/phone remain the design PASS.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsxFiles(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/** Surfaces this slice owns. Approval UI, seating logic, AI/agent
 *  panels, hall-twin/3D/seat-map and the wedding film belong to
 *  sibling slices and are deliberately out of scope. */
const OWNED_PREFIXES = [
  "src/components/dashboard/",
  "src/components/invite/",
  "src/components/door/",
  "src/components/guests/",
  "src/components/settings/",
  "src/components/new-event/",
  "src/components/templates/",
  "src/app/home/",
  "src/app/team/",
  "src/features/door/",
];
const OWNED_FILES = new Set([
  "src/components/CustomVenueEditor.tsx",
  "src/components/TemplatePicker.tsx",
  "src/components/TemplatePreview.tsx",
  "src/components/ui.tsx",
  "src/components/ResendLink.tsx",
  "src/components/SettingsForm.tsx",
  "src/components/DeadlineDispositionForm.tsx",
]);
const EXCLUDED_FILES = new Set([
  "ApprovalQueue.tsx",
  "BulkSeating.tsx",
  "SwapSection.tsx",
  "VipAssign.tsx",
  "SeatingRulesList.tsx",
  "SeatingRuleAddForm.tsx",
  "SeatingRulesPanel.tsx",
  "SuggestionsSection.tsx",
]);

function ownedFiles(): string[] {
  return tsxFiles(join(process.cwd(), "src"))
    .map((p) => p.slice(process.cwd().length + 1))
    .filter((rel) => OWNED_FILES.has(rel) || OWNED_PREFIXES.some((pre) => rel.startsWith(pre)))
    .filter((rel) => !EXCLUDED_FILES.has(rel.split("/").pop() ?? ""));
}

/** Every literal className="…" / className={`…`} on a button/link. */
function actionClasses(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/<(?:button|a)\b[^>]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/gs)) {
    out.push(m[1] ?? m[2] ?? "");
  }
  return out;
}

describe("agentic3-d btn-secondary touch floor", () => {
  it("identity.css gives primary, secondary and btn-secondary one 44px floor", () => {
    const css = read("src/app/identity.css");
    // S9: primary floor is the Tier 3 --cta-min-h token (2.75rem).
    expect(read("src/app/tokens.css")).toContain("--cta-min-h: var(--btn-primary-h)"); // Design40: one primary height
    expect(read("src/app/tokens.css")).toContain("--btn-primary-h: 52px");
    expect(read("src/app/globals.css")).toContain("min-height: var(--cta-min-h)");
    // Coherence36: secondary/pill floor + radius live in the one
    // definition site (globals.css chrome primitives, tokenised);
    // identity.css keeps only the layered layout defaults.
    const globals = read("src/app/globals.css");
    expect(globals).toMatch(/\.btn-secondary \{[^}]*border-radius: var\(--radius-pill\);[^}]*min-height: var\(--btn-secondary-h\)/);
    expect(read("src/app/tokens.css")).toContain("--control-min-h: 44px");
    expect(css).toContain(".btn-secondary: one definition site");
    // Proof frame from remote head survives (tree-assembly drift guard).
    expect(css).toContain(".proof-frame");
  });

  it("no owned plain border pill renders under the floor", () => {
    const offenders: string[] = [];
    for (const rel of ownedFiles()) {
      for (const cls of actionClasses(read(rel))) {
        const literal = cls.replace(/\$\{[^}]*\}/g, " ");
        if (!/\brounded-full\b/.test(literal) || !/\bborder\b/.test(literal)) continue;
        if (/\b(btn-primary|btn-secondary|min-h-(11|12|14)|min-h-\[44px\]|h-(11|12|14))\b/.test(literal)) continue; // 44/48/56px floors
        offenders.push(`${rel}: ${literal.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the named small targets meet 44px", () => {
    expect(read("src/components/templates/SamplePreview.tsx")).not.toContain("h-8 w-8 rounded-full");
    expect(read("src/components/templates/SamplePreview.tsx")).toContain("h-11 w-11 rounded-full");
    expect(read("src/app/home/HomeDivision.tsx")).not.toContain("h-9 w-9");
    expect(read("src/components/invite/InviteScreen.tsx")).not.toContain("night-chevron mx-auto mt-2 flex h-10 w-10");
    expect(read("src/components/ui.tsx")).toContain("btn-secondary min-w-11 shrink-0 px-2"); // pill radius from .btn-secondary
  });

  it("door sync action uses the warning token, not a raw amber utility", () => {
    const door = read("src/components/door/door-shell.tsx");
    expect(door).not.toContain("border-amber-500");
    expect(door).toContain("var(--chrome-warning)");
  });
});
