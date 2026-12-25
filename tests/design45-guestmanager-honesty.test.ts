/**
 * GuestManager save/tidy silent-failure honesty (Design45).
 *
 * Audit findings pinned here:
 *  - save(): any 200/201 body read as saved — savedNotice counted the
 *    SUBMITTED rows, paste + review rows were cleared — even for a
 *    malformed body ({}) that saved nobody. Real route shape is
 *    201 { guests, saved, skipped:[{name,reason}] } with
 *    saved === guests.length and saved + skipped === submitted.
 *  - tidyUncertain(): `data.suggestions ?? []` then "tidied" — a
 *    malformed 200 said done while changing nothing. Real shape is
 *    200 { suggestions:[{index,name?,partySize?,group?,meal?}] }.
 *  - Same defect class in save(): a well-formed saved:0 (every row
 *    skipped server-side) still cleared the draft and claimed saved.
 *
 * Pins: malformed/failure never reads as success; failure is named in
 * place EN/AR (no raw server text in Arabic) with Try again re-running
 * the same action; paste + review draft survive every failure; success
 * counts come from the server's guests, not the submitted rows.
 * jsdom + mocked hostFetch, as tests/organizer-guest-manager-history-load.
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
const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({
  hostFetch: hostFetchMock,
  getHostSecret: () => null,
  withHost: (p: string) => p,
  csrfHeaders: () => ({}),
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
  url: "http://localhost:3107/events/e1",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const GuestManager = (await import("@/components/GuestManager")).default;

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const resp = (status: number, data: unknown): Promise<Resp> =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => data });

const EVENT_OK = {
  event: { name: "Nour & Menna", mealOptions: [], mealOptionsAr: [], venueId: null },
  guests: [],
  host: true,
  hasHostSecret: true,
};

/** Event load + audit always land; save/tidy behaviour is the variable. */
let saveImpl: () => Promise<Resp> = () => resp(201, {});
let tidyImpl: () => Promise<Resp> = () => resp(200, {});
function route() {
  hostFetchMock.mockImplementation((path: string, _id: string, init?: RequestInit) => {
    if (path === "/api/ai/organize-guests") return tidyImpl();
    if (path.endsWith("/audit")) return resp(200, { audit: [] });
    if (path.endsWith("/guests") && init?.method === "POST") return saveImpl();
    return resp(200, EVENT_OK);
  });
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
}
function render(lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: getDict(lang),
        children: React.createElement(GuestManager, { eventId: "e1", embedded: true }),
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
const retryButton = (c: HTMLElement, lang: "en" | "ar" = "en") =>
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === getDict(lang).tryAgain,
  );
function setPaste(c: HTMLElement, value: string) {
  const area = c.querySelector("textarea")!;
  const win = dom.window as unknown as Window & typeof globalThis;
  const setter = Object.getOwnPropertyDescriptor(
    win.HTMLTextAreaElement.prototype, "value",
  )?.set;
  act(() => {
    setter?.call(area, value);
    area.dispatchEvent(new win.Event("input", { bubbles: true }));
  });
}
const rowNameValues = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLInputElement>("li input")].map((i) => i.value);

async function pasteAndReview(c: HTMLElement, text: string, lang: "en" | "ar" = "en") {
  await flush();
  setPaste(c, text);
  act(() => buttonByText(c, getDict(lang).parse)?.click());
  await flush();
}
async function clickSave(c: HTMLElement) {
  const btn = [...c.querySelectorAll("button")].find((b) =>
    /Add \d+ invitations|إضافة \d+ دعوة/.test(b.textContent ?? ""),
  );
  expect(btn, "save button").toBeTruthy();
  await act(async () => btn!.click());
  await flush();
}

beforeEach(() => {
  hostFetchMock.mockReset();
  saveImpl = () => resp(201, {});
  tidyImpl = () => resp(200, {});
  route();
});

describe("GuestManager save honesty", () => {
  it("malformed 201 ({}) never reads saved: draft kept, failure named, retry saves for real", async () => {
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 1");
      expect(rowNameValues(container)).toContain("Sara Adel");
      await clickSave(container); // saveImpl returns 201 {}
      expect(container.textContent).toContain(getDict("en").guestsSaveFailed);
      expect(container.textContent).not.toContain("Saved:");
      expect(container.querySelector("textarea")!.value).toContain("Sara Adel");
      expect(rowNameValues(container)).toContain("Sara Adel");
      const retry = retryButton(container);
      expect(retry, "Try again").toBeTruthy();
      saveImpl = () => resp(201, {
        guests: [
          { id: "g1", name: "Sara Adel", partySize: 2 },
          { id: "g2", name: "Omar Adel", partySize: 1 },
        ],
        saved: 2,
        skipped: [],
      });
      await act(async () => retry!.click());
      await flush();
      expect(container.textContent).toContain("Saved: 2 invitations");
      expect(container.querySelector("textarea")!.value).toBe("");
      expect(rowNameValues(container)).not.toContain("Sara Adel");
    } finally {
      cleanup();
    }
  });

  it("a saved count that disagrees with guests/skipped is failure, not success", async () => {
    saveImpl = () => resp(201, {
      guests: [{ id: "g1", name: "Sara Adel", partySize: 2 }],
      saved: 2, // claims 2, returns 1 guest, 0 skipped for 2 submitted
      skipped: [],
    });
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 1");
      await clickSave(container);
      expect(container.textContent).toContain(getDict("en").guestsSaveFailed);
      expect(container.textContent).not.toContain("Saved:");
      expect(rowNameValues(container)).toContain("Omar Adel");
    } finally {
      cleanup();
    }
  });

  it("well-formed saved:0 (all rows skipped) keeps the draft and names it — no fake Saved", async () => {
    saveImpl = () => resp(201, {
      guests: [],
      saved: 0,
      skipped: [
        { name: "Sara Adel", reason: "Name is too long — at most 120 characters" },
        { name: "Omar Adel", reason: "Name is too long — at most 120 characters" },
      ],
    });
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 1");
      await clickSave(container);
      expect(container.textContent).toContain(getDict("en").guestsSaveNone);
      expect(container.textContent).not.toContain("Saved:");
      expect(container.querySelector("textarea")!.value).toContain("Sara Adel");
      expect(rowNameValues(container)).toContain("Sara Adel");
    } finally {
      cleanup();
    }
  });

  it("partial save counts the server's guests, not the submitted rows", async () => {
    saveImpl = () => resp(201, {
      guests: [{ id: "g1", name: "Sara Adel", partySize: 2 }],
      saved: 1,
      skipped: [{ name: "Omar Adel", reason: "Name is too long — at most 120 characters" }],
    });
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 1");
      await clickSave(container);
      expect(container.textContent).toContain("Saved: 1 invitation");
      expect(container.textContent).not.toContain("Saved: 2");
    } finally {
      cleanup();
    }
  });

  it("500 in Arabic names the failure in Arabic, never raw server text, draft kept", async () => {
    saveImpl = () => resp(500, { error: "database exploded badly" });
    const { container, cleanup } = render("ar");
    try {
      await pasteAndReview(container, "Sara Adel, 2", "ar");
      await clickSave(container);
      expect(container.textContent).toContain(getDict("ar").guestsSaveFailed);
      expect(container.textContent).not.toContain("database exploded");
      expect(container.textContent).not.toContain(getDict("en").guestsSaveFailed);
      expect(retryButton(container, "ar")).toBeTruthy();
      expect(rowNameValues(container)).toContain("Sara Adel");
    } finally {
      cleanup();
    }
  });
});

describe("GuestManager tidy honesty", () => {
  async function pasteUncertain(c: HTMLElement) {
    await pasteAndReview(c, "1234567\nClean Name, 2");
    const btn = buttonByText(c, "Tidy 1 uncertain");
    expect(btn, "tidy button").toBeTruthy();
    return btn!;
  }

  it("malformed 200 ({}) never says tidied: failure named, rows unchanged, retry tidies", async () => {
    const { container, cleanup } = render();
    try {
      const tidyBtn = await pasteUncertain(container);
      await act(async () => tidyBtn.click()); // tidyImpl returns 200 {}
      await flush();
      expect(container.textContent).toContain(getDict("en").pasteTidyFailed);
      expect(container.textContent).not.toContain(getDict("en").pasteTidyDone);
      const retry = retryButton(container);
      expect(retry, "Try again").toBeTruthy();
      tidyImpl = () => resp(200, {
        suggestions: [{ index: 0, name: "Mona Adel", partySize: 1, group: null, meal: null }],
      });
      await act(async () => retry!.click());
      await flush();
      expect(container.textContent).toContain(getDict("en").pasteTidyDone);
      expect(rowNameValues(container)).toContain("Mona Adel");
    } finally {
      cleanup();
    }
  });

  it("well-formed but empty suggestions say nothing was tidied, not done", async () => {
    tidyImpl = () => resp(200, { suggestions: [] });
    const { container, cleanup } = render();
    try {
      const tidyBtn = await pasteUncertain(container);
      await act(async () => tidyBtn.click());
      await flush();
      expect(container.textContent).toContain(getDict("en").pasteTidyNone);
      expect(container.textContent).not.toContain(getDict("en").pasteTidyDone);
      expect(retryButton(container)).toBeTruthy();
    } finally {
      cleanup();
    }
  });

  it("wrong-typed suggestion fields are malformed, not done", async () => {
    tidyImpl = () => resp(200, { suggestions: [{ index: "0", name: 5 }] });
    const { container, cleanup } = render();
    try {
      const tidyBtn = await pasteUncertain(container);
      await act(async () => tidyBtn.click());
      await flush();
      expect(container.textContent).toContain(getDict("en").pasteTidyFailed);
      expect(container.textContent).not.toContain(getDict("en").pasteTidyDone);
    } finally {
      cleanup();
    }
  });
});

describe("response-shape guards + dict parity", () => {
  it("guards accept only the real route shapes", async () => {
    const mod = await import("@/components/guests/guest-import-response").catch(() => null);
    expect(mod, "guest-import-response module").toBeTruthy();
    const { parseGuestSaveResponse, parseTidySuggestions } = mod!;
    expect(parseGuestSaveResponse({ guests: [], saved: 0, skipped: [] }, 0))
      .toEqual({ saved: 0, people: 0, skipped: [] });
    expect(parseGuestSaveResponse(null, 1)).toBeNull();
    expect(parseGuestSaveResponse({ guests: "x", saved: 1, skipped: [] }, 1)).toBeNull();
    expect(parseGuestSaveResponse(
      { guests: [{ id: "", name: "Sara", partySize: 1 }], saved: 1, skipped: [] }, 1,
    )).toBeNull();
    expect(parseGuestSaveResponse(
      { guests: [], saved: 0, skipped: [{ name: "Sara" }] }, 1,
    )).toBeNull();
    expect(parseTidySuggestions({ suggestions: [] })).toEqual([]);
    expect(parseTidySuggestions({})).toBeNull();
    expect(parseTidySuggestions({ suggestions: [{ index: -1 }] })).toBeNull();
    expect(parseTidySuggestions({ suggestions: [{ index: 0, partySize: 99 }] })).toBeNull();
    expect(parseTidySuggestions(
      { suggestions: [{ index: 0, name: "Mona", partySize: 2, group: null, meal: null }] },
    )).toHaveLength(1);
  });

  it("new failure copy exists in both languages, Arabic in Arabic", () => {
    for (const key of ["guestsSaveFailed", "guestsSaveNone", "pasteTidyNone"] as const) {
      expect(getDict("en")[key], `en.${key}`).toBeTruthy();
      expect(getDict("ar")[key], `ar.${key}`).toBeTruthy();
      expect(getDict("ar")[key]).toMatch(/[\u0600-\u06FF]/);
      expect(getDict("en")[key]).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
});
