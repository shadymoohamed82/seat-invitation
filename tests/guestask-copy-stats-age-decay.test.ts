/**
 * R1 silent-failure residuals (lane D).
 *
 * 1. GuestAsk false "Copied": the draft-to-host button fired
 *    `void navigator.clipboard?.writeText(...)` and set copied=true
 *    unconditionally — a refused/absent clipboard still claimed
 *    "Copied — send it yourself", so the guest pasted whatever was
 *    already on the clipboard (or nothing) to their host. After:
 *    the CopyButton honesty pattern — "Copied" only after a copy
 *    that landed (clipboard, then legacy fallback), refusal named
 *    EN/AR in place, the draft shown for hand-copying, and the
 *    same button stays live as the retry.
 *
 * 2. StatsSection frozen freshness: StaleDataLine said "Updated
 *    just now" forever while pollStale was false, however old
 *    lastUpdatedAt was (hidden tab, laptop sleep, phase-aware
 *    poller stopped 12 h after start). After: the label decays
 *    with elapsed time — just now under a minute, then
 *    "Updated N minutes/hours/days ago" (Intl relative time, so
 *    Arabic plurals are correct) — re-rendered by ONE local timer
 *    aimed at the next bucket boundary. No fetch, no extra
 *    polling cost. staleOnly rooms keep their contract: silent
 *    while not poll-stale, stale named with its time + retry.
 *
 * jsdom harness: same pattern as
 * tests/dashboard-poll-stale-honesty.test.ts.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import type { VenueTheme } from "@/lib/types";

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
  url: "http://localhost:3107/invite/tok",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const GuestAsk = (await import("@/components/invite/GuestAsk")).default;
const { StaleDataLine } = await import("@/components/dashboard/StatsSection");

const THEME: VenueTheme = {
  bg: "#000", surface: "#111", ink: "#fff", muted: "#aaa",
  gold: "#c9a227", goldDeep: "#8a6d1a", burgundy: "#7a1f2b",
};

const roots: { root: Root; container: HTMLDivElement }[] = [];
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
  roots.push({ root, container });
  return container;
}

afterEach(async () => {
  for (const { root, container } of roots.splice(0)) {
    await act(async () => { root.unmount(); });
    container.remove();
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function flush() {
  await act(async () => {
    for (let i = 0; i < 25; i++) await Promise.resolve();
  });
}

function buttonWith(container: HTMLElement, text: string) {
  return [...container.querySelectorAll("button")]
    .find((b) => (b.textContent ?? "").includes(text));
}

/** Open GuestAsk, ask a free-text question, land on the unknown answer. */
async function askUnknown(lang: "en" | "ar") {
  const dict = getDict(lang);
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true,
    json: async () => ({ answer: "unknown-answer", known: false }),
  })));
  const container = render(
    React.createElement(GuestAsk, {
      token: "tok", status: "CONFIRMED",
      hasSeat: false, hasMeal: false, theme: THEME,
    }),
    lang,
  );
  await act(async () => { buttonWith(container, dict.askTitle)!.click(); });
  const input = container.querySelector("input")!;
  const win = dom.window as unknown as {
    HTMLInputElement: typeof HTMLInputElement;
    Event: typeof Event;
  };
  const setter = Object.getOwnPropertyDescriptor(
    win.HTMLInputElement.prototype, "value",
  )!.set!;
  await act(async () => {
    setter.call(input, "Is there parking nearby?");
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
  });
  await act(async () => { buttonWith(container, dict.askButton)!.click(); });
  await flush();
  expect(container.textContent).toContain("unknown-answer");
  return { container, dict };
}

function setClipboard(writeText: () => Promise<void>, execOk: boolean) {
  // The component reads the bare global `navigator` (Node's own,
  // kept by this harness), so stub the clipboard there.
  Object.defineProperty(globalThis.navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  (document as unknown as Record<string, unknown>).execCommand =
    vi.fn(() => execOk);
}

describe("GuestAsk draft copy — never a false Copied", () => {
  it.each(["en", "ar"] as const)(
    "%s: clipboard refused + fallback refused names the failure, draft stays hand-copyable, retry then succeeds",
    async (lang) => {
      const { container, dict } = await askUnknown(lang);
      setClipboard(() => Promise.reject(new Error("denied")), false);
      const draft = buttonWith(container, dict.askDraftToHost)!;
      await act(async () => { draft.click(); });
      await flush();
      // Refusal named in place; success never claimed.
      expect(container.textContent).toContain(dict.copyFailed);
      expect(container.textContent).not.toContain(dict.askCopied);
      // "Copy it by hand" is real: the draft text is on screen.
      expect(container.textContent).toContain("Is there parking nearby?");
      // Retry stays: same button, still enabled, now succeeds.
      const retry = buttonWith(container, dict.copyFailed)!;
      expect(retry.disabled).toBe(false);
      setClipboard(() => Promise.resolve(), false);
      await act(async () => { retry.click(); });
      await flush();
      expect(container.textContent).toContain(dict.askCopied);
      expect(container.textContent).not.toContain(dict.copyFailed);
    },
  );

  it("clipboard absent entirely (insecure context): fallback refusal is named, not silent", async () => {
    const { container, dict } = await askUnknown("en");
    Object.defineProperty(globalThis.navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });
    (document as unknown as Record<string, unknown>).execCommand =
      vi.fn(() => false);
    await act(async () => {
      buttonWith(container, dict.askDraftToHost)!.click();
    });
    await flush();
    expect(container.textContent).toContain(dict.copyFailed);
    expect(container.textContent).not.toContain(dict.askCopied);
  });

  it("clipboard succeeds first try: Copied (characterisation)", async () => {
    const { container, dict } = await askUnknown("en");
    setClipboard(() => Promise.resolve(), false);
    await act(async () => {
      buttonWith(container, dict.askDraftToHost)!.click();
    });
    await flush();
    expect(container.textContent).toContain(dict.askCopied);
  });
});

describe("StaleDataLine — freshness label decays with age", () => {
  const MIN = 60_000;
  const line = (ageMs: number, extra: Record<string, unknown> = {}) =>
    React.createElement(StaleDataLine, {
      lastUpdatedAt: Date.now() - ageMs,
      pollStale: false,
      onRetry: () => {},
      ...extra,
    });

  it("under a minute still reads Updated just now (characterisation)", () => {
    const c = render(line(30_000));
    expect(c.textContent).toContain("Updated just now");
  });

  it("5 minutes old no longer claims just now (EN)", () => {
    const c = render(line(5 * MIN));
    expect(c.textContent).not.toContain("Updated just now");
    expect(c.textContent).toContain("Updated 5 minutes ago");
  });

  it("5 minutes old decays in Arabic too, correct plural", () => {
    const c = render(line(5 * MIN), "ar");
    expect(c.textContent).not.toContain(getDict("ar").dashboardUpdatedJustNow);
    expect(c.textContent).toContain("قبل ٥ دقائق");
  });

  it("hours and days decay honestly, never frozen at just now", () => {
    expect(render(line(2 * 60 * MIN)).textContent)
      .toContain("Updated 2 hours ago");
    expect(render(line(26 * 60 * MIN)).textContent)
      .toContain("Updated 1 day ago");
  });

  it("decays live at the minute boundary with no remount and no fetch", async () => {
    vi.useFakeTimers();
    const t0 = Date.now();
    vi.setSystemTime(t0);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const c = render(
      React.createElement(StaleDataLine, {
        lastUpdatedAt: t0 - 59_000, pollStale: false, onRetry: () => {},
      }),
    );
    expect(c.textContent).toContain("Updated just now");
    await act(async () => { vi.advanceTimersByTime(2_000); });
    expect(c.textContent).toContain("Updated 1 minute ago");
    // The timer re-arms for the next boundary — decay keeps
    // stepping instead of freezing at the first aged label.
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(c.textContent).toContain("Updated 2 minutes ago");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("staleOnly rooms stay silent while not poll-stale, however old (no clutter contract)", () => {
    const c = render(line(30 * MIN, { staleOnly: true }));
    expect(c.textContent).toBe("");
  });

  it("poll-stale still names the absolute time + retry, not an age (characterisation)", () => {
    const c = render(line(30 * MIN, { pollStale: true }));
    expect(c.textContent).toContain("Showing data from");
    expect(c.textContent).toContain("Try again");
    expect(c.textContent).not.toContain("minutes ago");
  });
});
