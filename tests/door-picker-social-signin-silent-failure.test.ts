/**
 * R1 silent-failure lane A — door picker + social sign-in buttons.
 *
 * Defects pinned here:
 *  - DoorEventPicker: a malformed 200 from /api/checkin/events
 *    (no events array, or entries off the real shape) read exactly
 *    like "you have no events" and offered the sign-in prompt; the
 *    sign-in prompt also showed beside a named load failure. A
 *    stale retry response could overwrite a fresher one.
 *  - SocialSignInButtons: a failed / non-ok / malformed status
 *    answer rendered nothing — indistinguishable from "no social
 *    provider configured" — and a failed provider start (non-ok,
 *    malformed 200 with no url, unsafe url, network) silently
 *    re-enabled the button with no named failure.
 *
 * Pattern: malformed 200 = named failure + in-place retry, never
 * empty/success; success only on the real success shape; seq guard
 * against stale responses; EN/AR parity, no raw server error.
 * jsdom + mocked fetch, same pattern as
 * tests/silent-failure-r1-sweep.test.ts.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", resolvedTheme: "light", setTheme: () => {} }),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (html?: string, options?: Record<string, unknown>) => { window: JsdomWindow };
};
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
if (!jsdomMod) throw new Error("jsdom is required for this test file");
const dom = new jsdomMod.JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3107/door",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const { DoorEventPicker } = await import("@/features/door");
const SocialSignInButtons = (await import("@/components/SocialSignInButtons")).default;

const en = getDict("en");
const ar = getDict("ar");
const fetchMock = vi.fn();

async function flush() {
  await act(async () => {
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 0));
    }
  });
}
// CI #530: a fixed 50-macrotask flush raced the lazy picker chunk
// under parallel CI load — the first tests read the Suspense
// fallback before the chunk (and its fetch) landed. Wait for the
// actual settled text instead: stronger, and load-independent.
async function flushUntil(container: HTMLElement, text: string) {
  for (let i = 0; i < 500; i++) {
    if (container.textContent?.includes(text)) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
  throw new Error(`timed out waiting for: ${text}`);
}
function render(node: React.ReactNode, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: getDict(lang),
        children: node,
      }),
    );
  });
  return {
    container,
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
  };
}
const buttonByText = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
const okJson = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const errJson = (status: number, data: unknown) =>
  Promise.resolve({ ok: false, status, json: async () => data });
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

const ownEvent = {
  id: "ev-own", name: "Layla wedding", date: "2027-06-01T19:00:00.000Z",
  doorPinSet: true, guestCount: 42, mine: true,
};
const demoEvent = { ...ownEvent, id: "demo-x", name: "Demo night", mine: false };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("DoorEventPicker malformed-200 honesty", () => {
  it("a 200 with no events array is a named failure with retry, never the sign-in empty state", async () => {
    fetchMock.mockImplementationOnce(() => okJson({}));
    const view = render(React.createElement(DoorEventPicker));
    await flushUntil(view.container, en.checkinEventsFailed);
    expect(view.container.textContent).not.toContain(en.doorBareSignIn);
    // In-place retry recovers to the real list.
    fetchMock.mockImplementationOnce(() => okJson({ events: [ownEvent] }));
    act(() => buttonByText(view.container, en.tryAgain)?.click());
    await flushUntil(view.container, "Layla wedding");
    expect(view.container.textContent).not.toContain(en.checkinEventsFailed);
    view.cleanup();
  });

  it("a 200 whose entries are off the real shape is a named failure, not an empty list", async () => {
    fetchMock.mockImplementationOnce(() =>
      okJson({ events: [{ id: "ev1", name: "Night" }] }));
    const view = render(React.createElement(DoorEventPicker));
    await flushUntil(view.container, en.checkinEventsFailed);
    expect(view.container.textContent).not.toContain(en.doorBareSignIn);
    view.cleanup();
  });

  it("a non-ok answer names the failure without the sign-in prompt beside it", async () => {
    fetchMock.mockImplementationOnce(() => errJson(500, { error: "boom raw" }));
    const view = render(React.createElement(DoorEventPicker));
    await flushUntil(view.container, en.checkinEventsFailed);
    expect(view.container.textContent).not.toContain(en.doorBareSignIn);
    expect(view.container.textContent).not.toContain("boom raw");
    view.cleanup();
  });

  it("a stale retry answer never overwrites the fresher one (seq guard)", async () => {
    fetchMock.mockImplementationOnce(() => errJson(500, {}));
    const view = render(React.createElement(DoorEventPicker));
    await flushUntil(view.container, en.checkinEventsFailed);
    const stale = deferred<unknown>();
    const fresh = deferred<unknown>();
    fetchMock
      .mockImplementationOnce(() => stale.promise)
      .mockImplementationOnce(() => fresh.promise);
    const retry = buttonByText(view.container, en.tryAgain)!;
    act(() => { retry.click(); retry.click(); });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // Fresher answer lands first, stale failure lands after.
    fresh.resolve({ ok: true, status: 200, json: async () => ({ events: [ownEvent] }) });
    await flush();
    stale.resolve({ ok: false, status: 500, json: async () => ({}) });
    await flush();
    expect(view.container.textContent).toContain("Layla wedding");
    expect(view.container.textContent).not.toContain(en.checkinEventsFailed);
    view.cleanup();
  });

  it("a real empty list still offers sign-in, and only own events are listed (characterisation)", async () => {
    fetchMock.mockImplementationOnce(() => okJson({ events: [] }));
    const empty = render(React.createElement(DoorEventPicker));
    await flushUntil(empty.container, en.doorBareSignIn);
    expect(empty.container.textContent).not.toContain(en.checkinEventsFailed);
    empty.cleanup();

    fetchMock.mockImplementationOnce(() => okJson({ events: [demoEvent, ownEvent] }));
    const view = render(React.createElement(DoorEventPicker));
    await flushUntil(view.container, "Layla wedding");
    expect(view.container.textContent).not.toContain("Demo night");
    view.cleanup();
  });
});

describe("SocialSignInButtons silent-failure honesty", () => {
  it("a failed status answer is named with in-place retry, never reads as 'no providers'", async () => {
    fetchMock.mockImplementationOnce(() => errJson(500, { error: "raw status boom" }));
    const view = render(React.createElement(SocialSignInButtons, { enabled: true }));
    await flush();
    expect(view.container.textContent).toContain(en.authBetterLoadFailed);
    expect(view.container.textContent).not.toContain("raw status boom");
    fetchMock.mockImplementationOnce(() => okJson({ providers: ["google"] }));
    act(() => buttonByText(view.container, en.tryAgain)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.authBetterGoogle);
    expect(view.container.textContent).not.toContain(en.authBetterLoadFailed);
    view.cleanup();
  });

  it("a malformed 200 status answer is a named failure, not an empty provider list", async () => {
    fetchMock.mockImplementationOnce(() => okJson({ providers: "google" }));
    const view = render(React.createElement(SocialSignInButtons, { enabled: true }));
    await flush();
    expect(view.container.textContent).toContain(en.authBetterLoadFailed);
    expect(view.container.textContent).not.toContain(en.authBetterGoogle);
    view.cleanup();

    fetchMock.mockImplementationOnce(() => okJson({ providers: ["gitlab"] }));
    const view2 = render(React.createElement(SocialSignInButtons, { enabled: true }));
    await flush();
    expect(view2.container.textContent).toContain(en.authBetterLoadFailed);
    view2.cleanup();
  });

  it("no providers configured still renders nothing; flag off never probes (characterisation)", async () => {
    fetchMock.mockImplementationOnce(() => okJson({ providers: [] }));
    const view = render(React.createElement(SocialSignInButtons, { enabled: true }));
    await flush();
    expect(view.container.textContent).toBe("");
    view.cleanup();

    const off = render(React.createElement(SocialSignInButtons, { enabled: false }));
    await flush();
    expect(off.container.textContent).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    off.cleanup();
  });

  it("a failed provider start is named, never raw server text, and the button retries in place", async () => {
    fetchMock.mockImplementationOnce(() => okJson({ providers: ["google"] }));
    const view = render(React.createElement(SocialSignInButtons, { enabled: true }));
    await flush();
    fetchMock.mockImplementationOnce(() => errJson(500, { error: "provider exploded raw" }));
    act(() => buttonByText(view.container, en.authBetterGoogle)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.authBetterStartFailed);
    expect(view.container.textContent).not.toContain("provider exploded raw");
    expect(buttonByText(view.container, en.authBetterGoogle)?.disabled).toBe(false);

    // Malformed 200 (no url) is also a named failure, never success.
    fetchMock.mockImplementationOnce(() => okJson({}));
    act(() => buttonByText(view.container, en.authBetterGoogle)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.authBetterStartFailed);
    expect(buttonByText(view.container, en.authBetterGoogle)?.disabled).toBe(false);

    // An unsafe url is never navigated to; it is a named failure.
    fetchMock.mockImplementationOnce(() => okJson({ url: "javascript:alert(1)" }));
    act(() => buttonByText(view.container, en.authBetterGoogle)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.authBetterStartFailed);
    expect(buttonByText(view.container, en.authBetterGoogle)?.disabled).toBe(false);
    view.cleanup();
  });

  it("Arabic failure copy is Arabic-only and shown in Arabic mode (parity)", async () => {
    expect(ar.authBetterLoadFailed).toMatch(/[؀-ۿ]/);
    expect(ar.authBetterLoadFailed).not.toMatch(/[A-Za-z]/);
    expect(ar.authBetterStartFailed).toMatch(/[؀-ۿ]/);
    expect(ar.authBetterStartFailed).not.toMatch(/[A-Za-z]/);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const view = render(
      React.createElement(SocialSignInButtons, { enabled: true }), "ar");
    await flush();
    expect(view.container.textContent).toContain(ar.authBetterLoadFailed);
    expect(view.container.textContent).toContain(ar.tryAgain);
    expect(view.container.textContent).not.toContain(en.authBetterLoadFailed);
    view.cleanup();
  });
});
