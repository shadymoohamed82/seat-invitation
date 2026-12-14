/**
 * R2-5 creative loading tiers ("The night is being set").
 * Checks defined before code:
 * - Tier 0: nothing renders before 200 ms (no skeleton flash).
 * - Tier 1: pending = gold hairline, no animate-spin, label kept
 *   (bare dict.loading button swaps gone from owned surfaces).
 * - Tier 2: shape-true skeleton, chrome tokens, 1.6 s champagne
 *   sweep, RTL-reversed, reduced-motion static, aria-busy +
 *   visually-hidden status, constellation <= 120 dots.
 * - Tier 3: named step + real-milestone segments, never a fake %.
 * - Door: skeleton rows only (operational), never bare loading.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Root } from "react-dom/client";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: () => {}, themes: ["light", "dark", "system"], systemTheme: "light", resolvedTheme: "light" }),
  ThemeProvider: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));

import { getDict } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import {
  LOADING_DELAY_MS,
  DelayedLoading,
  LoadingRegion,
  NightProgress,
  PendingHairline,
  Skeleton,
  SkeletonRows,
  TableConstellation,
} from "@/components/shared/loading";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
function withLang(lang: "en" | "ar", el: React.ReactElement) {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: lang, initialDict: getDict(lang), children: el,
    }),
  );
}

// jsdom harness (same pattern as loading-phase2)
type JsdomWindow = Window & { close(): void };
const jsdomMod = (await import(/* @vite-ignore */ "js" + "dom").catch(() => null)) as
  | { JSDOM: new (h?: string, o?: Record<string, unknown>) => { window: JsdomWindow } }
  | null;
let createRootFn: ((c: Element) => Root) | null = null;
if (jsdomMod) {
  const dom = new jsdomMod.JSDOM("<!DOCTYPE html><html><body></body></html>", {
    url: "http://localhost:3000/", pretendToBeVisual: true,
  });
  const g = globalThis as unknown as Record<string, unknown>;
  for (const k of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "Event", "CustomEvent"]) {
    try { Object.defineProperty(g, k, { value: (dom.window as unknown as Record<string, unknown>)[k], configurable: true, writable: true }); } catch { /* keep node */ }
  }
  g.window = g;
  createRootFn = (await import("react-dom/client")).createRoot;
}
afterEach(() => { vi.useRealTimers(); });

describe("tier 0 timing discipline", () => {
  it("delay is exactly 200 ms", () => { expect(LOADING_DELAY_MS).toBe(200); });
  it.skipIf(!createRootFn)("renders nothing at 199 ms, skeleton at 200 ms", async () => {
    vi.useFakeTimers();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRootFn!(container);
    await act(async () => {
      root.render(React.createElement(LanguageProvider, {
        initialLang: "en", initialDict: getDict("en"),
        children: React.createElement(DelayedLoading, null,
          React.createElement("div", { "data-skeleton": "true" }, "shape")),
      }));
    });
    expect(container.querySelector("[data-skeleton]")).toBeNull();
    await act(async () => { vi.advanceTimersByTime(199); });
    expect(container.querySelector("[data-skeleton]")).toBeNull();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(container.querySelector("[data-skeleton]")).not.toBeNull();
    await act(async () => root.unmount());
  });
});

describe("tier 1 hairline, no spinner", () => {
  it("PendingHairline is a hairline, aria-hidden, never animate-spin", () => {
    const html = renderToStaticMarkup(React.createElement(PendingHairline));
    expect(html).toContain("pending-hairline");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("animate-spin");
  });
  it("owned surfaces carry no bare dict.loading and no animate-spin", () => {
    const owned = [
      "src/components/ui.tsx", "src/components/shared/loading.tsx",
      "src/components/dashboard/DashboardStates.tsx",
      "src/components/invite/InviteFlowStates.tsx",
      "src/components/invite/EntryCard.tsx",
      "src/components/AccountPanel.tsx",
      "src/components/dashboard/TemplatesSection.tsx",
      "src/components/dashboard/BulkSeating.tsx",
      "src/components/dashboard/SeatingRulesPanel.tsx",
      "src/components/TemplatePicker.tsx",
      "src/app/home/HomeTemplates.tsx",
      "src/features/door/door-view.tsx",
      "src/features/door/door-picker.tsx",
      "src/components/door/door-shell.tsx",
      "src/components/door/door-scan-sections.tsx",
      "src/components/door/door-guest-sections.tsx",
      "src/components/StarterRowsSkeleton.tsx",
    ];
    for (const f of owned) {
      const src = read(f);
      expect(src, f).not.toContain("{dict.loading}");
      expect(src, f).not.toContain("animate-spin");
      expect(src, f).not.toMatch(/\?\s*dict\.loading\s*:/);
    }
  });
});

describe("tier 2 skeleton + constellation + aria", () => {
  it("Skeleton is decorative; LoadingRegion owns aria-busy + sr-only status", () => {
    const html = withLang("en", React.createElement(LoadingRegion,
      { label: "The night is being set…", children: React.createElement(Skeleton, { className: "h-4 w-20" }) }));
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain("sr-only");
    expect(html).toContain("The night is being set…");
    expect(html).toContain("skeleton");
  });
  it("constellation caps at 120 dots and is aria-hidden", () => {
    const html = renderToStaticMarkup(React.createElement(TableConstellation, { tables: 40, seatsPerTable: 10 }));
    expect((html.match(/constellation-dot/g) ?? []).length).toBeLessThanOrEqual(120);
    expect(html).toContain('aria-hidden="true"');
    const small = renderToStaticMarkup(React.createElement(TableConstellation, { tables: 12, seatsPerTable: 8 }));
    expect((small.match(/constellation-dot/g) ?? []).length).toBe(96);
  });
  it("CSS: chrome tokens, 1.6 s sweep, RTL reverse, reduced-motion static", () => {
    const css = read("src/app/globals.css");
    const block = css.slice(css.indexOf(".skeleton {"), css.indexOf(".divider-diamond"));
    expect(block).toContain("--chrome-");
    expect(block).toContain("1.6s");
    expect(block).not.toContain("rgb(0 0 0");
    expect(css).toContain('html[dir="rtl"] .skeleton');
    const rm = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(rm).toContain(".skeleton");
    expect(rm).toContain(".pending-hairline");
    expect(rm).toContain(".constellation-dot");
  });
  it("SkeletonRows renders operational rows with status", () => {
    const html = withLang("ar", React.createElement(SkeletonRows, { rows: 3, label: getDict("ar").doorLoadingGuests }));
    expect((html.match(/skeleton-row/g) ?? []).length).toBe(3);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(getDict("ar").doorLoadingGuests);
  });
});

describe("tier 3 named steps, no fake percent", () => {
  it("NightProgress names the current step, segments by milestone", () => {
    const en = getDict("en");
    const html = withLang("en", React.createElement(NightProgress, {
      steps: [
        { label: en.visionPhotoReceived, state: "done" },
        { label: en.visionReadingTables, state: "current" },
        { label: en.settingYourTables, state: "todo" },
      ],
    }));
    expect(html).toContain(en.visionReadingTables);
    expect(html).not.toContain("%");
    expect((html.match(/night-segment h-1/g) ?? []).length).toBe(3);
    expect(html).toContain('aria-live="polite"');
  });
  it("new step copy exists EN + AR, purity (no Latin in AR values)", () => {
    const en = getDict("en"); const ar = getDict("ar");
    for (const k of ["nightBeingSet", "settingYourTables", "doorLoadingGuests"] as const) {
      expect(en[k]).toBeTruthy(); expect(ar[k]).toBeTruthy();
      expect(ar[k]).not.toMatch(/[A-Za-z]/);
    }
    expect(Object.keys(en).length).toBe(Object.keys(ar).length);
  });
});
