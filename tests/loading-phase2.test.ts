/**
 * Loading Phase 2 — S-28 + L-12 (and later L-02 / L-04 / F-3).
 *
 * WHAT THIS FILE PROVES:
 * - S-28: CopyButton carries aria-live="polite" so a screen reader
 *   announces the "Copied" flip (the 2 s flip itself is unchanged).
 * - L-12(b): the theme toggle keeps all three icons mounted and
 *   cross-fades them with opacity only (200 ms, the L-12 curve) —
 *   the current icon is opaque, the other two are transparent, and
 *   tapping the toggle moves the opacity to the next icon.
 * - L-12(c): the language toggle's chrome sits in a span keyed by
 *   the current language with the 200 ms fade class, and the span
 *   survives a language switch (it remounts, the fade replays).
 *
 * WHAT IT CANNOT PROVE: that the 200 ms fades look right to a human
 * eye (verify:screens + Shady's real-phone pass), or that the CSS
 * classes exist in globals.css (the L-12 commit carries them; a
 * missing class degrades to an instant swap, never a break).
 *
 * ENVIRONMENT: the static tests run in node with
 * renderToStaticMarkup (same as tests/loading-hygiene.test.ts). The
 * interactive tests install jsdom in-file (same pattern as
 * tests/checkin-camera.test.ts) and skip when jsdom is absent.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Root } from "react-dom/client";

// Vitest/esbuild compiles JSX with the classic runtime
// (React.createElement), so rendering needs React on the global
// object — same as tests/checkin-camera.test.ts.
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

// Controllable theme for the L-12(b) tests (see the note above about
// the real provider's import-time window check).
const themeState = {
  theme: "light",
  setTheme: vi.fn((next: string) => {
    themeState.theme = next;
  }),
};
vi.mock("next-themes", () => ({
  useTheme: () => ({
    theme: themeState.theme,
    setTheme: themeState.setTheme,
    themes: ["light", "dark", "system"],
    systemTheme: "light",
    resolvedTheme: themeState.theme,
  }),
  ThemeProvider: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));

import { CopyButton, HoldTimer, ThemeToggle } from "@/components/ui";
import ResendLink from "@/components/ResendLink";
import BulkSeating from "@/components/dashboard/BulkSeating";
import type { GuestView, TableWithSeats, VenueTheme } from "@/lib/types";
import type { Suggestion } from "@/components/dashboard/SuggestionsSection";
import { InviteLoadingSkeleton } from "@/components/invite/InviteFlowStates";
import { getDict } from "@/lib/i18n";

// Provider props as a variable, not a fresh literal: the extra
// initialDict must not trip the OLD provider's excess-property check,
// while S-16's provider requires it. (Remove the indirection once
// S-16 lands and the old contract is gone.)
function providerProps(lang: "en" | "ar", children: React.ReactNode) {
  return {
    initialLang: lang,
    initialDict: getDict(lang),
    children,
  };
}
import {
  LanguageProvider,
  LanguageToggle,
} from "@/components/LanguageProvider";

// ---------------------------------------------------------------- jsdom

type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (
    html?: string,
    options?: Record<string, unknown>,
  ) => { window: JsdomWindow };
};

// Computed specifier (not a literal) so tsc does not demand bundled
// jsdom types — jsdom ships none and @types/jsdom is not installed.
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
const HAS_JSDOM = jsdomMod !== null;

/**
 * Trimmed mirror of vitest's own populateGlobal (same as
 * tests/checkin-camera.test.ts): copy every jsdom window key Node
 * does not already define. Node's own globals (fetch, crypto,
 * timers, URL, ...) are KEPT.
 */
function installJsdomGlobals(win: JsdomWindow) {
  const g = globalThis as unknown as Record<string, unknown>;
  const keys = new Set<string>();
  let obj: unknown = win;
  while (obj && obj !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(obj)) keys.add(key);
    obj = Object.getPrototypeOf(obj);
  }
  const overrides = new Map<string, unknown>();
  for (const key of keys) {
    if (key === "window" || key === "self" || key === "top" || key === "parent") {
      continue;
    }
    if (key in g) continue;
    Object.defineProperty(g, key, {
      configurable: true,
      enumerable: true,
      get() {
        if (overrides.has(key)) return overrides.get(key);
        const value: unknown = (win as unknown as Record<string, unknown>)[key];
        return typeof value === "function" && /^[a-z]/.test(key)
          ? (value as (...args: unknown[]) => unknown).bind(win)
          : value;
      },
      set(value: unknown) {
        overrides.set(key, value);
      },
    });
  }
  g.window = g;
  g.self = g;
  g.top = g;
  g.parent = g;
  try {
    Object.defineProperty(g, "navigator", {
      value: win.navigator,
      configurable: true,
      writable: true,
      enumerable: true,
    });
  } catch {
    // Keep Node's navigator.
  }
  try {
    Object.defineProperty(g.document as Document, "defaultView", {
      get: () => g,
      configurable: true,
    });
  } catch {
    // jsdom's defaultView already works — non-fatal either way.
  }
}

let jsdomWindow: JsdomWindow | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
}

afterAll(() => {
  jsdomWindow?.close();
});

// ------------------------------------------------------------------ S-28

describe("S-28 CopyButton aria-live", () => {
  it("announces the Copied flip politely (EN)", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("en", React.createElement(CopyButton, {
          text: "https://example.test/x",
          label: "Copy link",
        })),
      ),
    );
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Copy link");
  });

  it("announces the Copied flip politely (AR)", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("ar", React.createElement(CopyButton, {
          text: "https://example.test/x",
          label: "نسخ الرابط",
        })),
      ),
    );
    expect(html).toContain('aria-live="polite"');
  });
});

// ------------------------------------------- CopyButton copy honesty
// The shared CopyButton carries host links, door links, guest links
// and one-time reset/recovery codes. It must never claim "Copied"
// when nothing reached the clipboard (WebhookSection/TeamPanel
// precedent): a false "Copied" sends the organizer away to paste
// an old clipboard \u2014 or lose a shown-once code.
describe.skipIf(!HAS_JSDOM)("CopyButton copy honesty (jsdom)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  const dict = getDict("en");

  afterEach(async () => {
    if (root) await act(async () => { root!.unmount(); });
    root = null;
    container?.remove();
    container = null;
    vi.restoreAllMocks();
  });

  async function clickCopy(
    writeText: () => Promise<void>,
    execCommand: () => boolean,
  ): Promise<string> {
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    (document as unknown as Record<string, unknown>).execCommand =
      vi.fn(execCommand);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn!(container);
    await act(async () => {
      root!.render(
        React.createElement(
          LanguageProvider,
          providerProps("en", React.createElement(CopyButton, {
            text: "https://example.test/host-link",
            label: dict.copyLink,
          })),
        ),
      );
    });
    const button = container.querySelector("button")!;
    await act(async () => { button.click(); });
    await act(async () => {
      for (let i = 0; i < 25; i++) await Promise.resolve();
    });
    return button.textContent ?? "";
  }

  it("clipboard denied + fallback refused: never claims Copied", async () => {
    const label = await clickCopy(
      () => Promise.reject(new Error("denied")),
      () => false,
    );
    expect(label).not.toBe(dict.copied);
    expect(label).toBe(dict.copyFailed);
  });

  it("clipboard denied + fallback throws: failure is named, not silent", async () => {
    const label = await clickCopy(
      () => Promise.reject(new Error("denied")),
      () => { throw new Error("execCommand unavailable"); },
    );
    expect(label).toBe(dict.copyFailed);
  });

  it("clipboard succeeds: Copied (characterisation)", async () => {
    const label = await clickCopy(
      () => Promise.resolve(),
      () => false,
    );
    expect(label).toBe(dict.copied);
  });

  it("clipboard denied + fallback succeeds: Copied (characterisation)", async () => {
    const label = await clickCopy(
      () => Promise.reject(new Error("denied")),
      () => true,
    );
    expect(label).toBe(dict.copied);
  });
});

// ------------------------------------------------------- L-12(c) static

describe("L-12(c) language toggle fade (static)", () => {
  it("the toggle chrome sits in a keyed fade span", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps("en", React.createElement(LanguageToggle)),
      ),
    );
    expect(html).toContain('class="lang-fade"');
    expect(html).toContain("EN | عربي");
  });
});

// ------------------------------------------------------------------ L-04

describe("L-04 hold timer (static)", () => {
  // +500 ms absorbs the milliseconds between building expiresAt and
  // the render, so `remaining` lands exactly on the requested second.
  function renderHoldTimer(seconds: number, lang: "en" | "ar" = "en") {
    const expiresAt = new Date(Date.now() + seconds * 1000 + 500).toISOString();
    return renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        providerProps(
          lang,
          React.createElement(HoldTimer, { expiresAt, onExpire: () => {} }),
        ),
      ),
    );
  }

  it("at 300 s the underline is full and the countdown shows", () => {
    const html = renderHoldTimer(300);
    expect(html).toContain("05:00");
    expect(html).toContain("scaleX(1)");
    expect(html).not.toContain("1 minute left");
  });

  it("at 150 s the underline is half drained", () => {
    const html = renderHoldTimer(150);
    expect(html).toContain("02:30");
    expect(html).toContain("scaleX(0.5)");
  });

  it("at 62 s it still counts down", () => {
    const html = renderHoldTimer(62);
    expect(html).toContain("01:02");
    expect(html).not.toContain("1 minute left");
    expect(html).not.toContain("text-burgundy");
  });

  it("at 60 s the text becomes the warning in burgundy", () => {
    const html = renderHoldTimer(60);
    expect(html).toContain("1 minute left — confirm now");
    expect(html).toContain("text-burgundy");
    expect(html).toContain("01:00"); // Detail30: words + exact clock, unit never guessed
  });

  it("at 59 s the warning shows", () => {
    const html = renderHoldTimer(59);
    expect(html).toContain("1 minute left — confirm now");
  });

  it("the warning is Arabic in the Arabic UI", () => {
    const html = renderHoldTimer(30, "ar");
    expect(html).toContain("باقي دقيقة واحدة — أكّد دلوقتي");
  });
});

// ---------------------------------------------------- L-12(b)(c) live

describe.skipIf(!HAS_JSDOM)("L-12(b)(c) toggles (jsdom)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    themeState.theme = "light";
    // afterEach's restoreAllMocks strips the fn implementation, so
    // re-install it every test (mockClear alone keeps a bare fn).
    themeState.setTheme.mockClear();
    themeState.setTheme.mockImplementation((next: string) => {
      themeState.theme = next;
    });
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  // setLang loads the other dict chunk before switching state, so
  // the switch lands on a real task, not a microtask — poll for it.
  async function waitForLang(lang: string, timeoutMs = 5000) {
    const start = Date.now();
    await act(async () => {
      while (document.documentElement.lang !== lang) {
        if (Date.now() - start > timeoutMs) break;
        await new Promise((r) => setTimeout(r, 50));
      }
    });
  }

  function mount(node: React.ReactNode) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn!(container);
    return act(async () => {
      root!.render(node);
    });
  }

  async function unmount() {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
  }

  function themeToggleTree() {
    return React.createElement(
      LanguageProvider,
      providerProps("en", React.createElement(ThemeToggle)),
    );
  }

  function opaqueIndex() {
    const icons = container!.querySelectorAll("svg.theme-icon");
    expect(icons.length).toBe(3);
    return [...icons].findIndex(
      (el) => (el as SVGElement).style.opacity === "1",
    );
  }

  it("L-12(b): all three icons stay mounted, only the current one is opaque", async () => {
    // Source order is Sun, Moon, Monitor: light => 0, dark => 1,
    // system => 2. One fresh mount per theme value.
    for (const [theme, expected] of [
      ["light", 0],
      ["dark", 1],
      ["system", 2],
    ] as const) {
      themeState.theme = theme;
      await mount(themeToggleTree());
      await flushMicrotasks();
      expect(opaqueIndex()).toBe(expected);
      await unmount();
    }
  });

  it("L-12(b): tapping the toggle asks for the next theme", async () => {
    await mount(themeToggleTree());
    await flushMicrotasks();
    const button = container!.querySelector("button")!;
    await act(async () => {
      button.click();
    });
    await flushMicrotasks();
    // light -> dark; the mock records the ask, the provider would
    // apply it. The opacity mapping itself is covered above.
    expect(themeState.setTheme).toHaveBeenCalledWith("dark");
  });

  it("L-12(c): the fade span survives a language switch", async () => {
    await mount(
      React.createElement(
        LanguageProvider,
        providerProps("en", React.createElement(LanguageToggle)),
      ),
    );
    await flushMicrotasks();
    expect(container!.querySelectorAll("span.lang-fade").length).toBe(1);
    const button = container!.querySelector("button")!;
    await act(async () => {
      button.click();
    });
    await waitForLang("ar");
    // Keyed by lang, so the span remounts (the fade replays) and is
    // still exactly one fade span; the document switched to Arabic.
    expect(container!.querySelectorAll("span.lang-fade").length).toBe(1);
    expect(document.documentElement.lang).toBe("ar");
  });

  // ---------------------------------------------------------- L-02
  // The invite skeleton owns its own 10 s timer: before it the
  // skeleton holds the invitation's shape; at 10 s it is replaced
  // by the same error state a real load failure shows, with the
  // retry only when the caller wires onRetry.
  describe("L-02 invite skeleton timeout", () => {
    function skeletonTree(onRetry?: () => void) {
      return React.createElement(
        LanguageProvider,
        providerProps(
          "en",
          React.createElement(InviteLoadingSkeleton, { onRetry }),
        ),
      );
    }

    it("holds the skeleton before 10 s", async () => {
      vi.useFakeTimers();
      await mount(skeletonTree());
      await flushMicrotasks();
      await act(async () => {
        vi.advanceTimersByTime(9999);
      });
      expect(
        container!.querySelector('[aria-busy="true"]'),
      ).not.toBeNull();
      expect(container!.querySelectorAll('[role="status"]').length).toBeGreaterThan(0);
    });

    it("shows the error state at 10 s, with no retry until wired", async () => {
      vi.useFakeTimers();
      await mount(skeletonTree());
      await flushMicrotasks();
      await act(async () => {
        vi.advanceTimersByTime(10000);
      });
      expect(container!.textContent).toContain("This page didn't load");
      expect(
        container!.querySelector('[aria-busy="true"]'),
      ).toBeNull();
      expect([...container!.querySelectorAll("button")].some((b) => b.textContent?.includes("Try again"))).toBe(false);
    });

    it("the retry button calls onRetry when wired", async () => {
      vi.useFakeTimers();
      const onRetry = vi.fn();
      await mount(skeletonTree(onRetry));
      await flushMicrotasks();
      await act(async () => {
        vi.advanceTimersByTime(10000);
      });
      const button = [...container!.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again"))!;
      expect(button.textContent).toContain("Try again");
      await act(async () => {
        button.click();
      });
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it("unmounting before 10 s clears the timer", async () => {
      vi.useFakeTimers();
      await mount(skeletonTree());
      await flushMicrotasks();
      await unmount();
      // Advancing past the timeout after unmount must not throw or
      // try to set state on the unmounted tree.
      await act(async () => {
        vi.advanceTimersByTime(20000);
      });
    });
  });

  // ---------------------------------------------------------- L-04
  // The hold calls onExpire exactly once at zero (the interval is
  // cleared with it), and never before.
  describe("L-04 hold expiry", () => {
    it("calls onExpire once at zero", async () => {
      vi.useFakeTimers();
      // The component floors to whole seconds, so with a 3 s hold the
      // expiry fires on the 500 ms tick that first sees 0 s left
      // (at 2.5 s), not at exactly 3 s — pre-existing timing, the
      // server stays the authority on the hold.
      const onExpire = vi.fn();
      const expiresAt = new Date(Date.now() + 3000).toISOString();
      await mount(
        React.createElement(
          LanguageProvider,
          providerProps(
            "en",
            React.createElement(HoldTimer, { expiresAt, onExpire }),
          ),
        ),
      );
      await flushMicrotasks();
      await act(async () => {
        vi.advanceTimersByTime(1500);
      });
      expect(onExpire).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(onExpire).toHaveBeenCalledTimes(1);
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      expect(onExpire).toHaveBeenCalledTimes(1);
    });
  });
});

// ------------------------------------------------------------------ F-3

const F3_THEME: VenueTheme = {
  bg: "#000000",
  surface: "#111111",
  ink: "#ffffff",
  muted: "#aaaaaa",
  gold: "#C9A227",
  goldDeep: "#8a6d1f",
  burgundy: "#6D1A2D",
};

function f3Guest(id: string, name: string, group: string): GuestView {
  return {
    id,
    eventId: "evt-1",
    name,
    partySize: 1,
    token: null,
    entryCode: null,
    status: "CONFIRMED",
    meal: null,
    note: null,
    mode: "choose",
    isVip: false,
    // Living Demo (020): a plain fixture guest is not a sample.
    isSample: false, isWalkin: false, waitlistAt: null,
    source: "private",
    approved: true,
    reminderSentAt: null, inviteSentAt: null, linkOpenedAt: null, linkOpenCount: 0, reminderCount: 0,
    checkedInAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    phone: null,
    group,
    accessRequest: null,
  sectionId: null,
    answers: null,
    seats: [],
    checkinMethod: null,
  };
}

function f3Table(
  id: string,
  label: string,
  free: number,
  booked: number,
): TableWithSeats {
  const seats: TableWithSeats["seats"] = [];
  for (let i = 0; i < free; i++) {
    seats.push({
      id: `${id}-s${i}`,
      tableId: id,
      eventId: "evt-1",
      label: `${i + 1}`,
      status: "FREE",
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: label,
      tableKind: "round",
      tableVip: false,
      tableX: 10,
      tableY: 10,
    });
  }
  for (let i = 0; i < booked; i++) {
    seats.push({
      id: `${id}-b${i}`,
      tableId: id,
      eventId: "evt-1",
      label: `b${i + 1}`,
      status: "BOOKED",
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: "other-guest",
      tableLabel: label,
      tableKind: "round",
      tableVip: false,
      tableX: 10,
      tableY: 10,
    });
  }
  return {
    id,
    eventId: "evt-1",
    label,
    kind: "round",
    x: 10,
    y: 10,
    vip: false,
    seats,
  };
}

describe("F-3 disabled-button reason lines (static)", () => {
  it("ResendLink: empty inputs → main button disabled + reason line", () => {
    const html = renderToStaticMarkup(
      React.createElement(LanguageProvider, providerProps("en", React.createElement(ResendLink, { initialPath: "code" }))),
    );
    expect(html).toContain("Add your name and the code on your invitation first");
    expect(html).toContain("disabled");
  });

  it("ResendLink: phone variant → its own reason line when empty", () => {
    const html = renderToStaticMarkup(
      React.createElement(LanguageProvider, providerProps(
        "en",
        React.createElement(ResendLink, { eventId: "evt-1", initialPath: "phone" }),
      )),
    );
    expect(html).toContain("Enter your name and your phone number");
  });

  it("ResendLink: Arabic reason lines", () => {
    const html = renderToStaticMarkup(
      React.createElement(LanguageProvider, providerProps("ar", React.createElement(ResendLink, { initialPath: "code" }))),
    );
    expect(html).toContain("اكتب اسمك والكود اللي في دعوتك الأول.");
  });

  it("BulkSeating: no group picked → 'Pick a group first.'", () => {
    const html = renderToStaticMarkup(
      React.createElement(LanguageProvider, providerProps(
        "en",
        React.createElement(BulkSeating, {
          guests: [f3Guest("g1", "Aya", "Family"), f3Guest("g2", "Omar", "Family")],
          tables: [f3Table("t1", "Big", 2, 0)],
          suggestions: [] as Suggestion[],
          onRefreshSuggestions: () => {},
          onApplySuggestion: () => {},
          onAssign: async () => true,
          theme: F3_THEME,
          eventId: "evt-1",
        }),
      )),
    );
    expect(html).toContain("Pick a group first.");
    expect(html).toContain("disabled");
  });

  it("BulkSeating: Arabic reason line", () => {
    const html = renderToStaticMarkup(
      React.createElement(LanguageProvider, providerProps(
        "ar",
        React.createElement(BulkSeating, {
          guests: [f3Guest("g1", "Aya", "Family")],
          tables: [f3Table("t1", "Big", 2, 0)],
          suggestions: [] as Suggestion[],
          onRefreshSuggestions: () => {},
          onApplySuggestion: () => {},
          onAssign: async () => true,
          theme: F3_THEME,
          eventId: "evt-1",
        }),
      )),
    );
    expect(html).toContain("اختار مجموعة الأول.");
  });
});

describe.skipIf(!HAS_JSDOM)("F-3 disabled-button reason lines (jsdom)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    vi.useRealTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => null })),
    );
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
  });

  async function mountF3(el: React.ReactElement) {
    container = document.createElement("div");
    document.body.appendChild(container);
    const { createRoot } = await import("react-dom/client");
    root = createRoot(container);
    await act(async () => {
      root!.render(React.createElement(LanguageProvider, providerProps("en", el)));
    });
    return container;
  }

  function setInputValue(el: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(el, value);
    // Node already defines a global Event, so the jsdom installer kept
    // it — jsdom elements only accept events from the jsdom window.
    el.dispatchEvent(
      new (jsdomWindow as unknown as { Event: typeof Event }).Event(
        "input",
        { bubbles: true },
      ),
    );
  }

  function setSelectValue(el: HTMLSelectElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype,
      "value",
    )!.set!;
    setter.call(el, value);
    el.dispatchEvent(
      new (jsdomWindow as unknown as { Event: typeof Event }).Event(
        "change",
        { bubbles: true },
      ),
    );
  }

  it("ResendLink: typing name + code clears the reason and enables the button", async () => {
    const c = await mountF3(React.createElement(ResendLink, { initialPath: "code" }));
    const inputs = [...c.querySelectorAll("input")];
    expect(inputs.length).toBe(2);
    const button = [...c.querySelectorAll("button")].find((b) => b.textContent?.includes("Find my invitation"))!;
    expect(button.disabled).toBe(true);
    expect(c.textContent).toContain("Add your name and the code on your invitation first");
    await act(async () => {
      setInputValue(inputs[0], "Aya");
      setInputValue(inputs[1], "ML-ABC-12");
    });
    expect(button.disabled).toBe(false);
    expect(c.textContent).not.toContain("Add your name and the code on your invitation first");
  });

  it("BulkSeating: reason walks the priority — group → table → seats → none", async () => {
    const c = await mountF3(
      React.createElement(BulkSeating, {
        guests: [f3Guest("g1", "Aya", "Family"), f3Guest("g2", "Omar", "Family")],
        tables: [f3Table("t1", "Small", 1, 0), f3Table("t2", "Big", 2, 0)],
        suggestions: [] as Suggestion[],
        onRefreshSuggestions: () => {},
        onApplySuggestion: () => {},
        onAssign: async () => true,
        theme: F3_THEME,
        eventId: "evt-1",
      }),
    );
    const selects = [...c.querySelectorAll("select")];
    expect(selects.length).toBe(2);
    const seatButton = [...c.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Seat this group"),
    )!;
    expect(c.textContent).toContain("Pick a group first.");
    expect(seatButton.disabled).toBe(true);
    // Pick the group → now the table is missing.
    await act(async () => {
      setSelectValue(selects[0], "Family");
    });
    expect(c.textContent).toContain("Pick a table for this group.");
    // Pick the too-small table → not enough free seats.
    await act(async () => {
      setSelectValue(selects[1], "Small");
    });
    expect(c.textContent).toContain(
      "This table doesn't have enough free seats for this group.",
    );
    // Pick the fitting table → no reason, button enabled.
    await act(async () => {
      setSelectValue(selects[1], "Big");
    });
    expect(c.textContent).not.toContain("Pick a group first.");
    expect(c.textContent).not.toContain("Pick a table for this group.");
    expect(c.textContent).not.toContain("doesn't have enough free seats");
    expect(seatButton.disabled).toBe(false);
  });

  it("BulkSeating: a must-apart rule inside the group → blocked reason", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          rules: [
            {
              id: "r1",
              kind: "must_apart",
              guestAId: "g1",
              guestAName: "Aya",
              guestBId: "g2",
              guestBName: "Omar",
            },
          ],
        }),
      })),
    );
    const c = await mountF3(
      React.createElement(BulkSeating, {
        guests: [f3Guest("g1", "Aya", "Family"), f3Guest("g2", "Omar", "Family")],
        tables: [f3Table("t2", "Big", 2, 0)],
        suggestions: [] as Suggestion[],
        onRefreshSuggestions: () => {},
        onApplySuggestion: () => {},
        onAssign: async () => true,
        theme: F3_THEME,
        eventId: "evt-1",
      }),
    );
    // Let the rules prefetch land before picking.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const selects = [...c.querySelectorAll("select")];
    const seatButton = [...c.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Seat this group"),
    )!;
    await act(async () => {
      setSelectValue(selects[0], "Family");
    });
    await act(async () => {
      setSelectValue(selects[1], "Big");
    });
    expect(seatButton.disabled).toBe(true);
    expect(c.textContent).toContain("Blocked — must-apart");
  });
});
