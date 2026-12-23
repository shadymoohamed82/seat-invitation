/**
 * Operating-cost slice (2026-12-23): one language per visitor.
 *
 * The provider used to idle-preload the OTHER language's dict
 * chunk on every first visit — measured on the 2026-12-22
 * production build at 65,706 B gzip (AR chunk) / 56,478 B gzip
 * (EN chunk), downloaded and parsed by every guest, organizer
 * and door phone even though most never tap the toggle. The
 * comment claimed "~20 kB"; the chunk had outgrown it.
 *
 * The dict now loads on toggle INTENT (pointer-enter / focus on
 * the toggle) and setLang still awaits the chunk before
 * switching, so the toggle never flashes the wrong language —
 * a first tap without intent warm pays one chunk fetch, exactly
 * the fallback path that already existed.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const provider = readFileSync("src/components/LanguageProvider.tsx", "utf8");
const client = readFileSync("src/lib/i18n-client.ts", "utf8");

describe("dict loading costs one language per visitor", () => {
  it("no idle preload of the other language", () => {
    expect(provider).not.toContain("requestIdleCallback");
    expect(provider).not.toContain("preloaded after first paint");
    expect(client).not.toContain("preloaded after first paint");
  });

  it("toggle warms the other dict on intent, not on mount", () => {
    expect(provider).toContain("onPointerEnter");
    expect(provider).toContain("onFocus");
    expect(provider).toMatch(/loadDict\(lang === "en" \? "ar" : "en"\)/);
  });

  it("setLang still awaits the chunk before switching (no flash)", () => {
    expect(provider).toMatch(/loadDict\(next\)\.then\(\(nextDict\) => \{/);
    const thenBlock = provider.slice(provider.indexOf("loadDict(next).then"));
    expect(thenBlock.indexOf("setDict(nextDict)")).toBeGreaterThan(-1);
    expect(thenBlock.indexOf("setDict(nextDict)")).toBeLessThan(
      thenBlock.indexOf("setLangState(next)"),
    );
  });
});
