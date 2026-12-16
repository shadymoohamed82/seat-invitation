/**
 * File-size ratchet — clean-architecture guard (2026-12-16 audit).
 *
 * Standing bar: src files ≤600 lines (target ≤500), functions small,
 * no god modules. 19 legacy files exceed 600 today; each is named
 * below with its current size as a shrink-only cap. A named file may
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
  "src/app/api/ai/chat/route.ts": 1389,
  "src/app/home/profile/ProfileEditor.tsx": 879,
  "src/components/InviteFlow.tsx": 602,
  "src/components/TemplatePicker.tsx": 649,
  "src/components/dashboard/SeatingRulesPanel.tsx": 859,
  "src/components/dashboard/useDashboard.ts": 603,
  "src/components/new-event/useNewEventForm.ts": 601,
  "src/components/wedding-film/WeddingFilmSection.tsx": 618,
  "src/features/guests/guests.ts": 734,
  "src/features/seating/booking.ts": 1461,
  "src/features/templates/templates.ts": 877,
  "src/lib/db.ts": 838,
  "src/lib/host-accounts.ts": 653,
  "src/lib/i18n-core.ts": 739,
  "src/lib/i18n/ar.ts": 3317,
  "src/lib/i18n/en.ts": 3485,
  "src/lib/shared/layout-generation.ts": 1735,
  "src/lib/shared/venue-parsing.ts": 1045,
  "src/lib/types.ts": 665,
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
