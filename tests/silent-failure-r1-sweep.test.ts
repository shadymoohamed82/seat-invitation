/**
 * R1 silent-failure sweep (Lane C) — five surfaces beyond the
 * already-swept set.
 *
 * Defects pinned here:
 *  - HallOneTap: a failed / non-ok / malformed same-day conflict
 *    check read exactly like "no conflict" (the create response's
 *    warnings arrive only AFTER the event exists), and a failed
 *    create could show the server's raw English (or a JSON parse
 *    message) in Arabic mode.
 *  - ClaimLegacyEvent: a network failure was reported as "that is
 *    not a management link", and any 200 — even a malformed body
 *    with no claimed:true — was reported as claimed.
 *  - CateringFreeze / NightReport / ProducerCards copy buttons:
 *    `navigator.clipboard?.writeText(...).then(...)` silently did
 *    nothing with no clipboard, and a rejected copy left the label
 *    unchanged — failure never named (CopyButton's copyFailed
 *    precedent). One shared honest copy helper now serves all.
 *
 * Existing dict keys only, plus one EN/AR pair
 * (hallConflictCheckFailed) naming the unknown calendar check.
 * jsdom + mocked fetch/clipboard, same pattern as
 * tests/host-calm-silent-failure.test.ts.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
vi.mock("@/lib/host-client", () => ({
  hostFetch: vi.fn(),
  getHostSecret: () => null,
  withHost: (p: string) => p,
  csrfHeaders: () => ({}),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import type { Event, GuestView, VenueTheme } from "@/lib/types";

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
  url: "http://localhost:3107/home",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const HallOneTap = (await import("@/app/home/HallOneTap")).default;
const ClaimLegacyEvent = (await import("@/app/home/ClaimLegacyEvent")).default;
const CateringFreeze = (await import("@/components/dashboard/CateringFreeze")).default;
const NightReport = (await import("@/components/dashboard/NightReport")).default;
const ProducerCards = (await import("@/components/dashboard/ProducerCards")).default;

const en = getDict("en");
const fetchMock = vi.fn();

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
function setValue(input: HTMLInputElement, value: string) {
  const win = dom.window as unknown as Window & typeof globalThis;
  const setter = Object.getOwnPropertyDescriptor(
    win.HTMLInputElement.prototype, "value",
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
    input.dispatchEvent(new win.Event("change", { bubbles: true }));
  });
}
const okJson = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const errJson = (status: number, data: unknown) =>
  Promise.resolve({ ok: false, status, json: async () => data });

const theme = {
  bg: "#fff", surface: "#fff", ink: "#111", muted: "#666",
  gold: "#b08d3e", goldDeep: "#8a6d2f", burgundy: "#5e1224",
} as VenueTheme;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(dom.window.navigator, "clipboard", {
    value: undefined, configurable: true,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator, configurable: true,
  });
});

describe("HallOneTap conflict check honesty", () => {
  const hall = {
    id: "hall1", name: "Rose Hall", nameAr: null, city: "", photoUrl: null,
    capacity: 100, setups: [], pastNights: 0, nextNight: null,
    defaults: {}, archived: false, createdAt: "", updatedAt: "",
  } as never;

  async function openWithDate() {
    const view = render(React.createElement(HallOneTap, { hall, dict: en, lang: "en" }));
    act(() => buttonByText(view.container, en.homeHallNewEvent)?.click());
    const date = view.container.querySelector<HTMLInputElement>(
      'input[type="datetime-local"]',
    )!;
    setValue(date, "2027-06-01T19:00");
    await flush();
    return view;
  }

  it("a failed conflict check is named unknown, never 'no conflict', and retries in place", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const view = await openWithDate();
    expect(view.container.textContent).toContain(en.hallConflictCheckFailed);
    fetchMock.mockImplementationOnce(() => okJson({ conflicts: [] }));
    act(() => buttonByText(view.container, en.tryAgain)?.click());
    await flush();
    expect(view.container.textContent).not.toContain(en.hallConflictCheckFailed);
    view.cleanup();
  });

  it("a malformed 200 conflict answer is unknown, not empty", async () => {
    fetchMock.mockImplementationOnce(() => okJson({}));
    const view = await openWithDate();
    expect(view.container.textContent).toContain(en.hallConflictCheckFailed);
    view.cleanup();
  });

  it("a failed create names the localized error, never the server's raw text", async () => {
    fetchMock.mockImplementationOnce(() => okJson({ conflicts: [] }));
    const view = await openWithDate();
    const name = view.container.querySelector<HTMLInputElement>(
      'input:not([type="datetime-local"])',
    )!;
    setValue(name, "Wedding night");
    fetchMock.mockImplementationOnce(() =>
      errJson(500, { error: "Hall is taken mate" }));
    act(() => buttonByText(view.container, en.hallCreateEventAction)?.click());
    await flush();
    for (const part of [en.errorTitle, en.errorWhy, en.errorNext])
      expect(view.container.textContent).toContain(part);
    expect(view.container.textContent).not.toContain("Hall is taken mate");
    view.cleanup();
  });
});

describe("ClaimLegacyEvent honesty", () => {
  async function pasteAndClaim() {
    const view = render(React.createElement(ClaimLegacyEvent, { dict: en }));
    const input = view.container.querySelector<HTMLInputElement>("input")!;
    setValue(input, "https://example.com/events/ev1?host=secret1");
    act(() => buttonByText(view.container, en.homeClaimAction)?.click());
    await flush();
    return { view, input };
  }

  it("a network failure is not 'that is not a management link'; the link stays for retry", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const { view, input } = await pasteAndClaim();
    for (const part of [en.errorTitle, en.errorWhy, en.errorNext])
      expect(view.container.textContent).toContain(part);
    expect(view.container.textContent).not.toContain(en.homeClaimBadLink);
    expect(input.value).toContain("secret1");
    view.cleanup();
  });

  it("a malformed 200 without claimed:true is never reported claimed", async () => {
    fetchMock.mockImplementationOnce(() => okJson({}));
    const { view } = await pasteAndClaim();
    expect(view.container.textContent).not.toContain(en.homeClaimDone);
    for (const part of [en.errorTitle, en.errorWhy, en.errorNext])
      expect(view.container.textContent).toContain(part);
    view.cleanup();
  });

  it("claimed:true still lands as done (characterisation)", async () => {
    fetchMock.mockImplementationOnce(() => okJson({ claimed: true }));
    const { view } = await pasteAndClaim();
    expect(view.container.textContent).toContain(en.homeClaimDone);
    view.cleanup();
  });
});

describe("copy buttons name failure (shared honest copy)", () => {
  it("CateringFreeze: no clipboard names copyFailed, never silent, never Copied", async () => {
    const event = {
      name: "Annual dinner", date: "2027-01-01T19:00:00.000Z",
      mealOptions: ["Meat"], mealOptionsAr: ["لحم"],
    } as unknown as Event;
    const view = render(React.createElement(CateringFreeze, {
      event, guests: [] as GuestView[], theme, hasSeating: false,
      freeze: { frozenAt: "2026-12-01T00:00:00.000Z", snapshot: { covers: 2, meals: { Meat: 2 } } },
      busy: false, onFreeze: () => {}, onUnfreeze: () => {},
    }));
    act(() => buttonByText(view.container, en.calmCopyDraft)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.copyFailed);
    expect(buttonByText(view.container, en.calmCopied)).toBeUndefined();
    view.cleanup();
  });

  it("NightReport: a rejected copy names copyFailed", async () => {
    Object.defineProperty(dom.window.navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("denied")) },
      configurable: true,
    });
    const event = {
      name: "Annual dinner", date: "2020-01-01T19:00:00.000Z",
      mealOptions: [], mealOptionsAr: [],
    } as unknown as Event;
    const view = render(React.createElement(NightReport, {
      event, guests: [] as GuestView[], theme,
    }));
    act(() => buttonByText(view.container, en.hnCopyReport)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.copyFailed);
    view.cleanup();
  });

  it("ProducerCards chase draft: no clipboard names copyFailed; a real copy still says copied", async () => {
    const soon = new Date(Date.now() + 2 * 24 * 3600_000).toISOString();
    const guests = [{
      id: "g1", status: "INVITED", partySize: 1, seats: [],
    }] as unknown as GuestView[];
    const view = render(React.createElement(ProducerCards, {
      eventId: "e1", eventName: "Dinner", eventDate: soon, guests,
      seatRequests: 0, freezeSnapshot: null, hasSeating: false,
    }));
    await flush();
    act(() => buttonByText(view.container, en.producerCopyDraft)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.copyFailed);
    Object.defineProperty(dom.window.navigator, "clipboard", {
      value: { writeText: () => Promise.resolve() }, configurable: true,
    });
    act(() => buttonByText(view.container, en.copyFailed)?.click());
    await flush();
    expect(view.container.textContent).toContain(en.producerCopied);
    view.cleanup();
  });
});
