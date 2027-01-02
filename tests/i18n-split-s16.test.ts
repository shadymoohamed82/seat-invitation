/**
 * S-16 (S3) — split the i18n dictionary per language.
 *
 * The client bundle must ship ONE language, not both: the dicts live
 * in src/lib/i18n/en.ts + ar.ts and load on demand (loadDict), the
 * active language arrives as the LanguageProvider's initialDict prop,
 * and the other language loads on toggle intent (2026-12-23). The server
 * module (@/lib/i18n) keeps its synchronous getDict + dicts for
 * server pages and tests.
 *
 * What this file proves (node, no DOM):
 * - loadDict returns the same dicts the server module serves;
 * - the draw-failure constants are the dictionary's English strings
 *   (the one place that must store raw English — see i18n-core);
 * - no client component imports the server module (that would
 *   silently re-bundle both dicts); server pages still do.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import {
  dicts,
  formatCount as serverCount,
  formatSeatCount as serverFmt,
  getDict,
} from "@/lib/i18n";
import {
  dicts as coreDicts,
  formatCount as coreCount,
  formatSeatCount as coreFmt,
} from "@/lib/i18n-core";
import {
  DRAW_FAILED_NOTICE_EN,
  dicts as clientDicts,
  formatCount as clientCount,
  formatSeatCount as clientFmt,
  loadDict,
} from "@/lib/i18n-client";
import * as coreNs from "@/lib/i18n-core";
import * as serverNs from "@/lib/i18n";
import * as clientNs from "@/lib/i18n-client";
import * as partyNs from "@/lib/i18n-party";
import { useLang } from "@/components/LanguageProvider";

const root = path.resolve(__dirname, "..");

function srcFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
    }
  };
  walk(path.join(root, dir));
  return out;
}

describe("S-16: per-language dict loading", () => {
  it("loadDict returns the server module's dicts, and caches them", async () => {
    expect(await loadDict("en")).toBe(getDict("en"));
    expect(await loadDict("ar")).toBe(getDict("ar"));
    expect(await loadDict("en")).toBe(await loadDict("en"));
  });

  it("EN and AR dicts carry the same keys", () => {
    const enKeys = Object.keys(dicts.en).sort();
    const arKeys = Object.keys(dicts.ar).sort();
    expect(arKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(900);
  });

  it("the draw-failure constants are the dictionary's English strings", () => {
    const en = getDict("en");
    expect(DRAW_FAILED_NOTICE_EN.title).toBe(en.customDrawFailed);
    expect(DRAW_FAILED_NOTICE_EN.why).toBe(en.customDrawFailedWhy);
    expect(DRAW_FAILED_NOTICE_EN.next).toBe(en.customDrawFailedNext);
  });
});

describe("S-16: the split holds at the import boundary", () => {
  it("no client component imports the server i18n module", () => {
    const offenders = srcFiles("src/components").filter((f) =>
      fs.readFileSync(f, "utf8").includes('from "@/lib/i18n"'),
    );
    expect(offenders).toEqual([]);
  });

  it("server pages still import the synchronous server module", () => {
    const serverFiles = srcFiles("src/app").filter((f) =>
      fs.readFileSync(f, "utf8").includes('from "@/lib/i18n"'),
    );
    expect(serverFiles.length).toBeGreaterThan(5);
    for (const f of serverFiles) {
      expect(fs.readFileSync(f, "utf8")).not.toContain(
        'from "@/lib/i18n-client"',
      );
    }
  });

  it("the dict data modules are imported dynamically only", () => {
    const staticImporters = srcFiles("src").filter((f) => {
      const text = fs.readFileSync(f, "utf8");
      // A type-only import (i18n-core's `import type { en }`) is
      // erased at compile time and bundles nothing — only value
      // imports count here.
      return text
        .split("\n")
        .some(
          (line) =>
            !line.trimStart().startsWith("import type") &&
            (line.includes('from "./i18n/en"') ||
              line.includes('from "./i18n/ar"') ||
              line.includes('from "@/lib/i18n/en"') ||
              line.includes('from "@/lib/i18n/ar"')),
        );
    });
    // Only the server module may statically import the dict data.
    expect(staticImporters.map((f) => path.relative(root, f))).toEqual([
      "src/lib/i18n.ts",
    ]);
  });

  it("one dicts registry across server, client and core (no split-brain)", () => {
    // Regression pin for the 2026-12-05 defect: `export *` + a named
    // import of ./i18n-core in the entry modules resolved to TWO
    // core instances under vitest's SSR transform — the server's
    // dicts was registered (en+ar) while the helpers read an empty
    // dicts and threw "Cannot read properties of undefined
    // (reading 'capacitySeats' / 'guestCountZero' / 'rulesCount')".
    // All three entries must share the one registry object.
    expect(dicts).toBe(coreDicts);
    expect(clientDicts).toBe(coreDicts);
    expect(Object.keys(coreDicts).sort()).toEqual(["ar", "en"]);
    expect(serverFmt(5, "en")).toBe("5 seats");
    expect(coreFmt(5, "en")).toBe("5 seats");
    expect(clientFmt(5, "en")).toBe("5 seats");
    expect(coreFmt(1, "en")).toBe("1 seat");
  });

  it("server + client re-export exactly core + party names", () => {
    // A helper added to i18n-core without a matching explicit
    // re-export would silently vanish from one entry point — fail
    // loudly here instead. (getDict / loadDict / getCachedDict are
    // entry-only and excluded.)
    // Party/day counters live in i18n-party (extracted for the
    // file-size ratchet; it imports the registry from core one-way,
    // so core cannot re-export it without a cycle). Entries must
    // carry core ∪ party — nothing more, nothing missing.
    const coreNames = [...Object.keys(coreNs), ...Object.keys(partyNs)].sort();
    const entryOnly = ["getDict", "loadDict", "getCachedDict"];
    const serverNames = Object.keys(serverNs)
      .filter((n) => !entryOnly.includes(n))
      .sort();
    const clientNames = Object.keys(clientNs)
      .filter((n) => !entryOnly.includes(n))
      .sort();
    expect(serverNames).toEqual(coreNames);
    expect(clientNames).toEqual(coreNames);
    // formatCount (added to core for the defects round) must be the
    // SAME function through every entry — not a copy that can drift.
    expect(serverCount).toBe(coreCount);
    expect(clientCount).toBe(coreCount);
    expect(serverCount(1200, "en")).toBe("1,200");
    expect(clientCount(1200, "ar")).toBe(coreCount(1200, "ar"));
  });

  it("useLang falls back to the registered EN dict when rendered bare", () => {
    // Regression pin for the 2026-12-05 defect: the split made
    // useLang() throw outside a provider, breaking every test that
    // renders a step component bare (new-event-split.test.ts).
    // Before the split the context carried a real EN default; the
    // fallback restores that contract from the registry.
    function Probe() {
      const { lang, dict } = useLang();
      return React.createElement("span", null, `${lang}:${dict.capacitySeats}`);
    }
    const html = renderToString(React.createElement(Probe));
    expect(html).toContain("en:{seats} seats");
  });
});
