/**
 * Host-calm silent failure — freeze/print honesty.
 *
 * Before: useHostCalm swallowed every failure. A failed load read
 * as "never frozen / never printed" (the kitchen freeze and the
 * print-pack version could exist server-side while the organizer
 * saw the empty state and acted on it); a failed freeze/unfreeze
 * tap changed nothing and said nothing; a failed print-record
 * still printed a pack claiming the next version, which the next
 * visit would claim again. Copy buttons in the same surfaces
 * claimed "Copied" without a clipboard.
 *
 * After: load failure is the load-failed notice + retry (never the
 * empty-state lie, freeze/print-pack actions held until the truth
 * loads); act failure is an honest error with the same button as
 * the retry; an unrecorded print pack does not print; "Copied"
 * only after a real copy. Existing dict keys only (EN/AR pure).
 *
 * jsdom + mocked hostFetch, same pattern as
 * tests/organizer-silent-load-siblings.test.ts. Cannot prove a
 * real browser failure — that is the live EN/AR mobile pass.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { readFileSync } from "node:fs";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({
  hostFetch: hostFetchMock,
  getHostSecret: () => null,
  withHost: (p: string) => p,
  csrfHeaders: () => ({}),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import type { Event, GuestView, VenueTheme } from "@/lib/types";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
type JsdomWindow = Window & { close(): void; print: () => void };
type JsdomModule = {
  JSDOM: new (html?: string, options?: Record<string, unknown>) => { window: JsdomWindow };
};
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
if (!jsdomMod) throw new Error("jsdom is required for this test file");
const dom = new jsdomMod.JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3107/events/e1",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const { useHostCalm } = await import("@/components/dashboard/useHostCalm");
const CateringFreeze = (await import("@/components/dashboard/CateringFreeze")).default;
const PrintSection = (await import("@/components/dashboard/PrintSection")).default;

const en = getDict("en");
const fail = () =>
  Promise.resolve({ ok: false, status: 500, json: async () => ({}) });
const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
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

const theme = {
  bg: "#fff", surface: "#fff", ink: "#111", muted: "#666",
  gold: "#b08d3e", goldDeep: "#8a6d2f", burgundy: "#5e1224",
} as VenueTheme;
const event = {
  name: "Annual dinner", date: "2027-01-01T19:00:00.000Z",
  mealOptions: ["Meat"], mealOptionsAr: ["لحم"],
} as unknown as Event;
const guests = [] as GuestView[];

/** Probe: renders the hook's truth + the same taps Dashboard wires. */
function Probe() {
  const calm = useHostCalm("e1");
  return React.createElement(
    "div",
    null,
    React.createElement("span", { "data-error": calm.error ?? "none" },
      calm.freeze ? "frozen" : "not-frozen"),
    React.createElement("button", {
      onClick: () => void calm.act("freeze", true),
    }, "probe-freeze"),
    React.createElement("button", {
      onClick: () => void calm.retry(),
    }, "probe-retry"),
  );
}

beforeEach(() => {
  hostFetchMock.mockReset();
});

describe("useHostCalm — failure is state, never the empty lie", () => {
  it("failed load sets error=load; retry recovers the real freeze", async () => {
    let calls = 0;
    hostFetchMock.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? fail()
        : ok({ freeze: { frozenAt: "2026-12-20T10:00:00.000Z", snapshot: { covers: 4, meals: { Meat: 4 } } }, lastPrint: null });
    });
    const { container, cleanup } = render(React.createElement(Probe));
    try {
      await flush();
      expect(container.querySelector("[data-error]")?.getAttribute("data-error")).toBe("load");
      await act(async () => buttonByText(container, "probe-retry")!.click());
      await flush();
      expect(container.querySelector("[data-error]")?.getAttribute("data-error")).toBe("none");
      expect(container.textContent).toContain("frozen");
    } finally { cleanup(); }
  });

  it("malformed 200 load is error=load, not a crash or empty state", async () => {
    hostFetchMock.mockImplementation(() => ok({ freeze: "nope", lastPrint: 3 }));
    const { container, cleanup } = render(React.createElement(Probe));
    try {
      await flush();
      expect(container.querySelector("[data-error]")?.getAttribute("data-error")).toBe("load");
    } finally { cleanup(); }
  });

  it("failed freeze tap sets error=act and stays not-frozen; next tap can succeed", async () => {
    let posts = 0;
    hostFetchMock.mockImplementation((_p: string, _id: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts += 1;
        return posts === 1
          ? Promise.reject(new Error("offline"))
          : ok({ freeze: { frozenAt: "2026-12-20T11:00:00.000Z", snapshot: { covers: 2, meals: { Meat: 2 } } } });
      }
      return ok({ freeze: null, lastPrint: null });
    });
    const { container, cleanup } = render(React.createElement(Probe));
    try {
      await flush();
      await act(async () => buttonByText(container, "probe-freeze")!.click());
      await flush();
      expect(container.querySelector("[data-error]")?.getAttribute("data-error")).toBe("act");
      expect(container.textContent).toContain("not-frozen");
      await act(async () => buttonByText(container, "probe-freeze")!.click());
      await flush();
      expect(container.querySelector("[data-error]")?.getAttribute("data-error")).toBe("none");
      expect(container.textContent).toContain("frozen");
    } finally { cleanup(); }
  });
});

describe("CateringFreeze — load/act failure surfaces", () => {
  const base = {
    event, guests, theme, hasSeating: true, freeze: null, busy: false,
    onFreeze: () => {}, onUnfreeze: () => {},
  };
  it("load failure: notice + retry, freeze held (no acting on unknown state)", async () => {
    const onCalmRetry = vi.fn();
    const { container, cleanup } = render(
      React.createElement(CateringFreeze, { ...base, calmError: "load", onCalmRetry }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(en.loadFailedTitle);
      const freezeBtn = buttonByText(container, en.calmFreezeNow);
      expect(freezeBtn?.disabled).toBe(true);
      await act(async () => buttonByText(container, en.tryAgain)!.click());
      expect(onCalmRetry).toHaveBeenCalledTimes(1);
    } finally { cleanup(); }
  });

  it("act failure: honest error, freeze button stays the retry (EN + AR pure)", async () => {
    const { container, cleanup } = render(
      React.createElement(CateringFreeze, { ...base, calmError: "act", onCalmRetry: () => {} }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(en.errorTitle);
      expect(buttonByText(container, en.calmFreezeNow)?.disabled).toBe(false);
    } finally { cleanup(); }
    const ar = render(
      React.createElement(CateringFreeze, { ...base, calmError: "act", onCalmRetry: () => {} }),
      "ar",
    );
    try {
      await flush();
      expect(ar.container.textContent).toContain(getDict("ar").errorTitle);
      expect(ar.container.textContent).not.toContain(en.errorTitle);
    } finally { ar.cleanup(); }
  });

  it("no clipboard: copy draft never claims Copied", async () => {
    const freeze = {
      frozenAt: "2026-12-20T10:00:00.000Z",
      snapshot: { covers: 1, meals: { Meat: 1 } },
    };
    const { container, cleanup } = render(
      React.createElement(CateringFreeze, { ...base, freeze }),
    );
    try {
      await flush();
      const copy = buttonByText(container, en.calmCopyDraft);
      expect(copy).toBeTruthy();
      await act(async () => copy!.click());
      await flush();
      expect(container.textContent).not.toContain(en.calmCopied);
    } finally { cleanup(); }
  });
});

describe("PrintSection — unrecorded pack never prints a version", () => {
  it("onPrintPack=false: no window.print, honest error; success prints", async () => {
    const printSpy = vi.fn();
    (window as unknown as { print: () => void }).print = printSpy;
    let recordOk = false;
    const { container, cleanup } = render(
      React.createElement(PrintSection, {
        event, guests, tables: [], theme, hasSeating: true,
        lastPrint: null, onPrintPack: async () => recordOk,
      }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(en.calmPrintNever);
      await act(async () => buttonByText(container, en.calmPrintPackButton)!.click());
      await flush();
      expect(printSpy).not.toHaveBeenCalled();
      expect(container.textContent).toContain(en.errorTitle);
      recordOk = true;
      await act(async () => buttonByText(container, en.calmPrintPackButton)!.click());
      await flush();
      expect(printSpy).toHaveBeenCalledTimes(1);
    } finally { cleanup(); }
  });

  it("load failure: no 'never printed' lie, pack held behind retry", async () => {
    const { container, cleanup } = render(
      React.createElement(PrintSection, {
        event, guests, tables: [], theme, hasSeating: true,
        lastPrint: null, onPrintPack: async () => true,
        calmError: "load", onCalmRetry: () => {},
      }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain(en.calmPrintNever);
      expect(buttonByText(container, en.calmPrintPackButton)?.disabled).toBe(true);
    } finally { cleanup(); }
  });
});

describe("structural pins — sibling sweep", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("no silent catch / unconditional Copied left in the calm surfaces", () => {
    const hook = read("src/components/dashboard/useHostCalm.ts");
    expect(hook).not.toContain("never-frozen state");
    expect(hook).not.toMatch(/if \(!r\.ok\) return;/);
    for (const f of ["CateringFreeze", "ProducerCards", "NightReport"]) {
      const src = read(`src/components/dashboard/${f}.tsx`);
      expect(src, f).not.toMatch(/writeText\([^)]*\)\s*;\s*setCopied\(true\)/);
      // R1 sweep: the one shared honest copy; a missing/rejecting
      // clipboard names copyFailed instead of silently resetting.
      expect(src, f).toContain("copyTextHonestly");
      expect(src, f).not.toContain("clipboard?.writeText");
      expect(src, f).toContain('"failed"');
    }
    // Dashboard wiring: the error reaches both surfaces.
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("calmError={calm.error}");
    expect(dash).toContain("onCalmRetry={calm.retry}");
  });
  it("reused copy stays language-pure", () => {
    for (const k of ["errorTitle", "errorWhy", "errorNext", "loadFailedTitle"] as const) {
      expect(getDict("en")[k]).not.toMatch(/[؀-ۿ]/);
      expect(getDict("ar")[k]).toMatch(/[؀-ۿ]/);
    }
  });
});
