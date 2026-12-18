/**
 * Agentic8 slice D — god-file extractions, behaviour preserved.
 *
 * WeddingFilmSection.tsx → wedding-film/film-ornaments.tsx
 * (BotanicalSprigs + EnvelopeSkeleton), i18n-core.ts →
 * lib/i18n-known-messages.ts (translateKnownMessage table).
 * Verbatim moves + re-exports: re-exported symbols are the very
 * same functions (identity, not copies), so no caller changed.
 * The new i18n module imports the Dict type only (erased), so
 * there is no runtime cycle back into i18n-core and no
 * import-time construction through a barrel (CI314 lesson).
 *
 * The ar/en dictionaries were assessed and NOT split: 14 test
 * files read en.ts/ar.ts as source text and pin keys inside
 * them, the documented append-a-key-to-BOTH-files workflow
 * assumes one literal per language, and a duplicate key across
 * spread-merged chunks would silently override instead of
 * failing in one literal. Their shrink-only caps remain.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import * as core from "@/lib/i18n-core";
import * as known from "@/lib/i18n-known-messages";
import * as server from "@/lib/i18n";
import * as client from "@/lib/i18n-client";
import * as film from "@/components/wedding-film/WeddingFilmSection";
import * as ornaments from "@/components/wedding-film/film-ornaments";
import { DEFAULT_EVENT_THEME } from "@/lib/types";

function lines(rel: string): number {
  const text = readFileSync(join(process.cwd(), rel), "utf8");
  return text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
}

describe("extracted files leave the ratchet (≤600, caps deleted)", () => {
  it("both originals and their siblings are ≤600 lines", () => {
    for (const rel of [
      "src/components/wedding-film/WeddingFilmSection.tsx",
      "src/components/wedding-film/film-ornaments.tsx",
      "src/lib/i18n-core.ts",
      "src/lib/i18n-known-messages.ts",
    ]) {
      expect(lines(rel), rel).toBeLessThanOrEqual(600);
    }
  });

  it("ratchet keeps only the two dictionary caps, unraised", () => {
    const ratchet = readFileSync(
      join(process.cwd(), "tests/eng-file-size-ratchet.test.ts"),
      "utf8",
    );
    expect(ratchet).not.toContain('"src/components/wedding-film/WeddingFilmSection.tsx"');
    expect(ratchet).not.toContain('"src/lib/i18n-core.ts"');
    expect(ratchet).toContain('"src/lib/i18n/ar.ts": 3380,');
    expect(ratchet).toContain('"src/lib/i18n/en.ts": 3549,');
    const caps = ratchet.match(/"src\/[^"]+": \d+,/g) ?? [];
    expect(caps).toHaveLength(2);
  });
});

describe("i18n-known-messages (extracted from i18n-core)", () => {
  it("re-exports are identical functions across core/server/client", () => {
    expect(core.translateKnownMessage).toBe(known.translateKnownMessage);
    expect(server.translateKnownMessage).toBe(known.translateKnownMessage);
    expect(client.translateKnownMessage).toBe(known.translateKnownMessage);
  });

  it("known-message translation unchanged in both languages", () => {
    const en = server.getDict("en");
    const ar = server.getDict("ar");
    const msg = "Could not read a name from this line.";
    expect(known.translateKnownMessage(msg, en)).toBe(en.warnNoName);
    expect(known.translateKnownMessage(msg, ar)).toBe(ar.warnNoName);
    // Unknown: English UI passes through, Arabic UI gets the
    // generic in-language message (never raw English).
    expect(known.translateKnownMessage("zzz unknown", en)).toBe("zzz unknown");
    expect(known.translateKnownMessage("zzz unknown", ar)).toBe(ar.error);
    // Already-in-language values pass through unchanged.
    expect(known.translateKnownMessage(ar.warnNoName, ar)).toBe(ar.warnNoName);
  });
});

describe("film-ornaments (extracted from WeddingFilmSection)", () => {
  it("EnvelopeSkeleton re-export is the identical component", () => {
    expect(film.EnvelopeSkeleton).toBe(ornaments.EnvelopeSkeleton);
  });

  it("skeleton and sprigs render their verbatim shapes", () => {
    const skeleton = renderToString(
      React.createElement(ornaments.EnvelopeSkeleton, {
        theme: DEFAULT_EVENT_THEME,
      }),
    );
    expect(skeleton).toContain("data-envelope-skeleton");
    expect(skeleton).toContain('aria-busy="true"');
    const sprigs = renderToString(
      React.createElement(ornaments.BotanicalSprigs, { colour: "#C9A227" }),
    );
    expect(sprigs).toContain('viewBox="0 0 220 28"');
    expect(sprigs).toContain("#C9A227");
  });
});
