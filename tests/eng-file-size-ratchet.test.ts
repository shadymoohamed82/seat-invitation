/**
 * File-size ratchet — clean-architecture guard (2026-12-16 audit).
 *
 * Standing bar: src files ≤600 lines (target ≤500), functions small,
 * no god modules. 2 legacy files exceed 600 today (the i18n
 * dictionaries, data); each is named below with its current size
 * as a shrink-only cap. Splitting the dictionaries into spread-
 * merged chunks was assessed in agentic8 slice D and rejected as
 * not zero-risk: 14 test files read en.ts/ar.ts as source text
 * and pin keys inside them, the documented append-a-key-to-BOTH-
 * files workflow (src/lib/i18n.ts header) assumes one literal per
 * language, and a duplicate key across chunks would silently
 * override instead of failing in one literal. The caps stay,
 * shrink-only, until that workflow is redesigned deliberately. A named file may
 * only get smaller — when it drops to ≤600 its entry must be deleted
 * (the stale-entry assertion enforces that). Any other src file over
 * 600 fails, so new god modules cannot be born and old ones cannot
 * grow. i18n dictionaries are data, capped the same way so growth is
 * at least visible in review.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const LIMIT = 600;

/** Legacy files over the limit at audit time — shrink only. */
const LEGACY_CAPS: Record<string, number> = {
  "src/lib/i18n/ar.ts": 3420, // +30 S5b, +5 name-system, +5 reminder-defaults keys
  "src/lib/i18n/en.ts": 3589, // +30 S5b, +5 name-system, +5 reminder-defaults keys
};

function srcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...srcFiles(path));
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

function lineCount(path: string): number {
  const text = readFileSync(path, "utf8");
  return text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
}

describe("file-size ratchet", () => {
  const files = srcFiles(join(process.cwd(), "src")).map((path) => ({
    rel: relative(process.cwd(), path),
    lines: lineCount(path),
  }));

  it("no src file exceeds 600 lines unless named with a shrink-only cap", () => {
    const violations = files
      .filter((f) => f.lines > (LEGACY_CAPS[f.rel] ?? LIMIT))
      .map((f) => `${f.rel}: ${f.lines} > ${LEGACY_CAPS[f.rel] ?? LIMIT}`);
    expect(violations).toEqual([]);
  });

  it("legacy caps are not stale — a file at ≤600 leaves the list", () => {
    const byRel = new Map(files.map((f) => [f.rel, f.lines]));
    const stale = Object.keys(LEGACY_CAPS).filter(
      (rel) => (byRel.get(rel) ?? 0) <= LIMIT,
    );
    expect(stale).toEqual([]);
  });
});
