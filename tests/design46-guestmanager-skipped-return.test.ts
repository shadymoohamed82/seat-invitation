/**
 * GuestManager skipped-row return + retry operation id (Design46 B).
 *
 * Residuals after Design45:
 *  - Partial save (some saved, some skipped server-side) cleared the
 *    whole review list: skipped rows survived only as a truncated
 *    name+reason line, their party size / phone / group / meal lost,
 *    nothing left to fix and resubmit. Unsubmitted empty-name review
 *    rows were lost the same way on any successful save.
 *  - Try again after a malformed-success response re-POSTed with no
 *    operation id, duplicating guests the server had committed.
 *
 * Pins: skipped rows return to the review list with their reason on
 * the row (EN + AR, reason translated, never raw English in Arabic),
 * editable fields intact; saved rows leave; counts stay server
 * truth; every save carries an operationId, a retry of the same
 * payload reuses it, an edited payload mints a new one, and a
 * confirmed outcome clears it so a deliberate re-import is new.
 * Nothing is auto-sent (saved copy says so, as before).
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

let saveImpl: () => Promise<Resp> = () => resp(201, {});
const saveBodies: { rows: unknown[]; operationId?: string }[] = [];
function route() {
  hostFetchMock.mockImplementation((path: string, _id: string, init?: RequestInit) => {
    if (path.endsWith("/audit")) return resp(200, { audit: [] });
    if (path.endsWith("/guests") && init?.method === "POST") {
      saveBodies.push(JSON.parse(String(init.body)));
      return saveImpl();
    }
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
const reviewRow = (c: HTMLElement, name: string) =>
  [...c.querySelectorAll("li")].find((li) =>
    [...li.querySelectorAll("input")].some((i) => i.value === name),
  );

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

const TOO_LONG = "Name is too long — at most 120 characters";

beforeEach(() => {
  hostFetchMock.mockReset();
  saveBodies.length = 0;
  saveImpl = () => resp(201, {});
  route();
});

describe("skipped rows return to review", () => {
  it("partial save: skipped row back in review with reason + fields intact, saved row gone, count is server's", async () => {
    saveImpl = () => resp(201, {
      guests: [{ id: "g1", name: "Sara Adel", partySize: 2 }],
      saved: 1,
      skipped: [{ name: "Omar Adel", reason: TOO_LONG, index: 1 }],
    });
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 3");
      await clickSave(container);
      expect(container.textContent).toContain("Saved: 1 invitation");
      expect(container.textContent).toContain("Nobody has been messaged");
      const omar = reviewRow(container, "Omar Adel");
      expect(omar, "skipped row returned to review").toBeTruthy();
      expect(omar!.textContent).toContain(TOO_LONG);
      // Party size survived the round trip — fixable, not re-typed.
      expect([...omar!.querySelectorAll("input")].map((i) => i.value)).toContain("3");
      expect(reviewRow(container, "Sara Adel")).toBeFalsy();
    } finally {
      cleanup();
    }
  });

  it("partial save in Arabic: row returns, reason in Arabic, no raw English reason on the row", async () => {
    saveImpl = () => resp(201, {
      guests: [{ id: "g1", name: "Sara Adel", partySize: 2 }],
      saved: 1,
      skipped: [{ name: "Omar Adel", reason: TOO_LONG, index: 1 }],
    });
    const { container, cleanup } = render("ar");
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 1", "ar");
      await clickSave(container);
      const omar = reviewRow(container, "Omar Adel");
      expect(omar, "skipped row returned to review (ar)").toBeTruthy();
      expect(omar!.textContent).toContain(getDict("ar").guestNameTooLong);
      expect(omar!.textContent).not.toContain(TOO_LONG);
    } finally {
      cleanup();
    }
  });

  it("an unsubmitted empty-name review row survives a successful save of the rest", async () => {
    saveImpl = () => resp(201, {
      guests: [{ id: "g1", name: "Sara Adel", partySize: 2 }],
      saved: 1,
      skipped: [],
    });
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "1234567\nSara Adel, 2");
      expect(rowNameValues(container)).toContain("");
      await clickSave(container);
      expect(container.textContent).toContain("Saved: 1 invitation");
      // The unreadable line is still there to fix — not silently lost.
      expect(container.textContent).toContain("1234567");
      expect(reviewRow(container, "Sara Adel")).toBeFalsy();
    } finally {
      cleanup();
    }
  });

  it("all skipped: every row stays in review with its reason, paste kept", async () => {
    saveImpl = () => resp(201, {
      guests: [],
      saved: 0,
      skipped: [
        { name: "Sara Adel", reason: TOO_LONG, index: 0 },
        { name: "Omar Adel", reason: TOO_LONG, index: 1 },
      ],
    });
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 1");
      await clickSave(container);
      expect(container.textContent).toContain(getDict("en").guestsSaveNone);
      expect(reviewRow(container, "Sara Adel")!.textContent).toContain(TOO_LONG);
      expect(reviewRow(container, "Omar Adel")!.textContent).toContain(TOO_LONG);
      expect(container.querySelector("textarea")!.value).toContain("Sara Adel");
    } finally {
      cleanup();
    }
  });
});

describe("save operation id", () => {
  it("malformed 201 then Try again reuses one operationId; editing a row mints a new one", async () => {
    const { container, cleanup } = render();
    try {
      await pasteAndReview(container, "Sara Adel, 2\nOmar Adel, 1");
      await clickSave(container); // malformed {}
      expect(container.textContent).toContain(getDict("en").guestsSaveFailed);
      expect(saveBodies).toHaveLength(1);
      expect(saveBodies[0].operationId).toBeTruthy();

      saveImpl = () => resp(500, { error: "boom" });
      const retry = retryButton(container);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(saveBodies).toHaveLength(2);
      // Same payload, same operation — server replays, never duplicates.
      expect(saveBodies[1].operationId).toBe(saveBodies[0].operationId);
      expect(saveBodies[1].rows).toEqual(saveBodies[0].rows);

      // Edit a name: a different payload is a different operation.
      const nameInput = reviewRow(container, "Sara Adel")!.querySelector("input")!;
      const win = dom.window as unknown as Window & typeof globalThis;
      const setter = Object.getOwnPropertyDescriptor(
        win.HTMLInputElement.prototype, "value",
      )?.set;
      act(() => {
        setter?.call(nameInput, "Sara Adel Hassan");
        nameInput.dispatchEvent(new win.Event("input", { bubbles: true }));
      });
      saveImpl = () => resp(201, {
        guests: [
          { id: "g1", name: "Sara Adel Hassan", partySize: 2 },
          { id: "g2", name: "Omar Adel", partySize: 1 },
        ],
        saved: 2,
        skipped: [],
      });
      await clickSave(container);
      expect(saveBodies).toHaveLength(3);
      expect(saveBodies[2].operationId).toBeTruthy();
      expect(saveBodies[2].operationId).not.toBe(saveBodies[0].operationId);
      expect(container.textContent).toContain("Saved: 2 invitations");
    } finally {
      cleanup();
    }
  });
});
