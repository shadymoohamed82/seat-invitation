/**
 * Language-toggle crash regression (2026-12-20).
 *
 * Root cause: loadDict's cache-hit branch minted a fresh
 * Promise.resolve(hit) on every call. LanguageProvider `use()`s
 * loadDict(initialLang); after a toggle + router.refresh() the
 * server re-renders with the new initialLang, the provider
 * re-renders, `use()` receives a brand-new promise every render,
 * suspends again, and React loops/crashes on the first tap a
 * stranger makes. The promise identity must be stable per
 * language forever — before, during, and after the load.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadDict } from "@/lib/i18n-client";

describe("language toggle stability", () => {
  it("loadDict returns the identical promise on cache hits", async () => {
    const first = loadDict("ar");
    expect(loadDict("ar")).toBe(first);
    await first;
    // Cache is warm now (the toggle-intent warm path): same promise,
    // never a fresh Promise.resolve per render.
    expect(loadDict("ar")).toBe(first);
    expect(loadDict("ar")).toBe(loadDict("ar"));
  });

  it("identity holds for both languages independently", async () => {
    const en = loadDict("en");
    const ar = loadDict("ar");
    expect(en).not.toBe(ar);
    await Promise.all([en, ar]);
    expect(loadDict("en")).toBe(en);
    expect(loadDict("ar")).toBe(ar);
  });

  it("provider adopts a changed initialLang (server refresh after toggle)", () => {
    const src = readFileSync("src/components/LanguageProvider.tsx", "utf8");
    // The provider must reconcile state when the server-rendered
    // initialLang changes under it, not keep the mount-time lang.
    expect(src).toContain("prevInitialLang");
    expect(src).toMatch(/initialLang !== prevInitialLang/);
  });
});
