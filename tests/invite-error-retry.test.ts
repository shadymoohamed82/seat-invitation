/**
 * B-INVITE add-on — InviteErrorScreen retry wiring (S-27/L-11 follow-up).
 *
 * WHAT THIS FILE PROVES (jsdom, mocked useInviteFlow):
 * - when the invite load fails (error set, no data), InviteFlow renders
 *   the error screen WITH a "Try again" button — the one-liner that
 *   passes onRetry={load};
 * - tapping "Try again" calls the hook's `load` — the retry re-runs the
 *   invite load in place (no full page reload, no lost place). The
 *   button itself rendering only when onRetry is wired is already
 *   covered by tests/loading-hygiene.test.ts (S-27); this file proves
 *   the InviteFlow side of the wire.
 *
 * WHAT IT CANNOT PROVE: a real failed load in a browser (the server
 * unreachable / 500 path) — that is the verify:screens pass, where the
 * error screen is read at 390 + 1280, EN + AR, light + dark.
 */
import { describe, expect, it, vi, type Mock } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

// LanguageProvider calls useRouter, so the router is mocked; the
// provider needs the active dict synchronously (S-16: initialDict).
// S-16 also made useLang() throw outside <LanguageProvider> — the
// InviteFlow render below goes through the provider wrap.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

// jsdom in-file, same pattern as tests/checkin-camera.test.ts (the repo
// has no DOM test setup): install the DOM globals, then import the
// component under test only after they exist. Computed specifier (not a
// literal) so tsc does not demand bundled jsdom types — jsdom ships
// none and @types/jsdom is not installed.
type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (
    html?: string,
    options?: Record<string, unknown>,
  ) => { window: JsdomWindow };
};
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(
  /* @vite-ignore */ JSDOM_SPECIFIER
).catch(() => null)) as JsdomModule | null;
if (!jsdomMod) throw new Error("jsdom is required for this test file");
const { JSDOM } = jsdomMod;
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3107/invite/t",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const InviteFlow = (await import("@/components/InviteFlow")).default;

// The mocked hook: a failed load (error set, no data) and a `load` spy.
// InviteFlow destructures ~40 fields; everything else is undefined,
// which the error branch never touches.
const mockFlow = vi.hoisted(() => ({
  flow: null as unknown as Record<string, unknown>,
}));
vi.mock("@/components/invite/useInviteFlow", () => ({
  useInviteFlow: () => mockFlow.flow,
}));

function renderInviteFlow(): { root: Root; container: HTMLDivElement } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: "en",
        initialDict: getDict("en"),
        children: React.createElement(InviteFlow, { token: "t" }),
      }),
    );
  });
  return { root, container };
}

describe("B-INVITE error-screen retry wiring", () => {
  it("a failed invite load renders Try again, and tapping it re-runs the load", () => {
    const load = vi.fn();
    mockFlow.flow = {
      dict: undefined,
      error: "This page didn't load",
      data: null,
      deleted: null,
      removed: null,
      invalidLink: false,
      load,
    };
    const { root, container } = renderInviteFlow();
    try {
      const button = [...container.querySelectorAll("button")].find((b) => b.textContent === "Try again");
      expect(button).not.toBeNull();
      expect(button!.textContent).toBe("Try again");
      act(() => {
        button!.click();
      });
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
