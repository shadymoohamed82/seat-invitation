/**
 * Silent-load next siblings — BulkSeating rules-load + ShareLinkSheet QR.
 *
 * Audit judgements (2026-12-23, confirmed still real in tree):
 *  - REAL: BulkSeating's seating-rules prefetch swallowed non-ok /
 *    thrown / malformed loads into rules=[] — the picker then claimed
 *    "Fits the rules" with no rules ever read. Failure must say so
 *    (existing rulesLoadFailed + tryAgain, EN/AR), suppress the fits
 *    claim until rules are known, and keep known rules visible when
 *    a reload fails. Seating itself stays available — the assign API
 *    still refuses a hard-rule breach per seat.
 *  - REAL: ShareLinkSheet's on-device QR generation swallowed failure
 *    into qrUrl=null — tapping "Show QR" showed nothing, no error, no
 *    retry, indistinguishable from no QR. Failure must say so
 *    (existing errorWhy + tryAgain) and retry must regenerate. A QR
 *    generated for a previous link must never stand for a new link.
 *
 * Existing dict keys only. jsdom + mocked hostFetch/qrcode, same
 * pattern as tests/silent-load-siblings.test.ts. Cannot prove a real
 * browser failure — that is the live EN/AR mobile pass.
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
const qrMock = vi.hoisted(() => vi.fn());
vi.mock("qrcode", () => ({ default: { toDataURL: qrMock } }));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import type { GuestView, TableWithSeats, VenueTheme } from "@/lib/types";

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
const BulkSeating = (await import("@/components/dashboard/BulkSeating")).default;
const ShareLinkSheet = (await import("@/components/dashboard/ShareLinkSheet")).default;

const en = getDict("en");
const ar = getDict("ar");
const theme = {
  bg: "#fff", surface: "#fff", ink: "#111", muted: "#666",
  gold: "#b08d3e", goldDeep: "#8a6d2f", burgundy: "#5e1224",
} as VenueTheme;

async function flush() {
  // The QR path crosses a dynamic import; give it several turns so
  // the assertion does not race module resolution under parallel load.
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}
function render(node: React.ReactNode, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const paint = (n: React.ReactNode) =>
    act(() => {
      root.render(
        React.createElement(LanguageProvider, {
          initialLang: lang,
          initialDict: getDict(lang),
          children: n,
        }),
      );
    });
  paint(node);
  return {
    container,
    rerender: paint,
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
  };
}
const buttonByText = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
function setSelectValue(el: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    (dom.window as unknown as { HTMLSelectElement: typeof HTMLSelectElement }).HTMLSelectElement.prototype,
    "value",
  )!.set!;
  setter.call(el, value);
  el.dispatchEvent(new (dom.window as unknown as { Event: typeof Event }).Event("change", { bubbles: true }));
}

function guest(id: string, name: string): GuestView {
  return {
    id, eventId: "evt-1", name, partySize: 1, entryCode: null,
    status: "CONFIRMED", meal: null, note: null, mode: "choose",
    isVip: false, isSample: false, isWalkin: false, waitlistAt: null,
    source: "private", approved: true, reminderSentAt: null,
    inviteSentAt: null, linkOpenedAt: null, linkOpenCount: 0,
    reminderCount: 0, checkedInAt: null,
    createdAt: "2026-12-01T00:00:00.000Z", phone: null,
    group: "Family", accessRequest: null, sectionId: null,
    answers: null, seats: [], checkinMethod: null,
  } as unknown as GuestView;
}
function table(): TableWithSeats {
  return {
    id: "t1", eventId: "evt-1", label: "Big", kind: "round",
    x: 10, y: 10, vip: false,
    seats: [0, 1].map((i) => ({
      id: `t1-s${i}`, tableId: "t1", eventId: "evt-1", label: `${i + 1}`,
      status: "FREE" as const, heldByGuestId: null, holdExpiresAt: null,
      bookedByGuestId: null, tableLabel: "Big", tableKind: "round" as const,
      tableVip: false, tableX: 10, tableY: 10,
    })),
  } as TableWithSeats;
}
const bulk = (eventId = "evt-1") =>
  React.createElement(BulkSeating, {
    guests: [guest("g1", "Aya"), guest("g2", "Omar")],
    tables: [table()],
    suggestions: [],
    onRefreshSuggestions: () => {},
    onApplySuggestion: () => {},
    onAssign: async () => true,
    theme,
    eventId,
  });
const fail = (status = 500) =>
  Promise.resolve({ ok: false, status, json: async () => ({}) });
const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });

beforeEach(() => {
  hostFetchMock.mockReset();
  qrMock.mockReset();
});

describe("BulkSeating rules-load failure", () => {
  it("non-ok load says so with retry and never claims 'Fits the rules'; retry with known-empty rules restores the claim", async () => {
    let calls = 0;
    hostFetchMock.mockImplementation(() => {
      calls += 1;
      return calls === 1 ? fail() : ok({ rules: [] });
    });
    const { container, cleanup } = render(bulk());
    try {
      await flush();
      expect(container.textContent).toContain(en.rulesLoadFailed);
      const selects = [...container.querySelectorAll("select")];
      await act(async () => setSelectValue(selects[0], "Family"));
      await act(async () => setSelectValue(selects[1], "Big"));
      expect(container.textContent).not.toContain(en.bulkVerdictFits);
      const retry = buttonByText(container, en.tryAgain);
      expect(retry, "Try again button").toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(container.textContent).not.toContain(en.rulesLoadFailed);
      expect(container.textContent).toContain(en.bulkVerdictFits);
    } finally {
      cleanup();
    }
  });

  it("thrown and malformed-200 loads are failures, not no-rules (AR copy)", async () => {
    hostFetchMock.mockImplementation(() => Promise.reject(new Error("down")));
    const first = render(bulk(), "ar");
    try {
      await flush();
      expect(first.container.textContent).toContain(ar.rulesLoadFailed);
      expect(buttonByText(first.container, ar.tryAgain)).toBeTruthy();
    } finally {
      first.cleanup();
    }
    hostFetchMock.mockImplementation(() => ok({ nope: true }));
    const second = render(bulk());
    try {
      await flush();
      expect(second.container.textContent).toContain(en.rulesLoadFailed);
    } finally {
      second.cleanup();
    }
  });

  it("known rules stay visible when a reload fails", async () => {
    let calls = 0;
    hostFetchMock.mockImplementation(() => {
      calls += 1;
      if (calls === 1)
        return ok({
          rules: [{
            id: "r1", kind: "must_apart", guestAId: "g1",
            guestAName: "Aya", guestBId: "g2", guestBName: "Omar",
          }],
        });
      return fail();
    });
    const { container, rerender, cleanup } = render(bulk());
    try {
      await flush();
      const selects = [...container.querySelectorAll("select")];
      await act(async () => setSelectValue(selects[0], "Family"));
      expect(container.textContent).toContain(en.bulkVerdictBlockedApart);
      // Reload (event change re-runs the same load) fails: the known
      // blocking verdict stays visible beside the honest notice.
      rerender(bulk("evt-2"));
      await flush();
      expect(container.textContent).toContain(en.rulesLoadFailed);
      expect(container.textContent).toContain(en.bulkVerdictBlockedApart);
    } finally {
      cleanup();
    }
  });
});

describe("ShareLinkSheet QR failure", () => {
  const sheet = (url: string) =>
    React.createElement(ShareLinkSheet, { role: "general" as const, url, theme });

  it("QR generation failure says so with retry instead of showing nothing; retry shows the QR", async () => {
    let calls = 0;
    qrMock.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error("qr failed"))
        : Promise.resolve("data:image/png;base64,QRDATA");
    });
    const { container, cleanup } = render(sheet("https://example.test/invite/general/e1"));
    try {
      await act(async () => buttonByText(container, en.shareShowQr)!.click());
      await flush();
      expect(container.querySelector("img")).toBeNull();
      expect(container.textContent).toContain(en.errorWhy);
      const retry = buttonByText(container, en.tryAgain);
      expect(retry, "Try again button").toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(container.querySelector("img")?.getAttribute("src")).toContain("QRDATA");
      expect(container.textContent).not.toContain(en.errorWhy);
    } finally {
      cleanup();
    }
  });

  it("a QR for a previous link never stands for a new link; failure on the new link is honest (AR)", async () => {
    qrMock.mockImplementation((url: string) =>
      url.endsWith("e1")
        ? Promise.resolve("data:image/png;base64,OLDQR")
        : Promise.reject(new Error("qr failed")),
    );
    const { container, rerender, cleanup } = render(
      sheet("https://example.test/invite/general/e1"),
      "ar",
    );
    try {
      await act(async () => buttonByText(container, ar.shareShowQr)!.click());
      await flush();
      expect(container.querySelector("img")?.getAttribute("src")).toContain("OLDQR");
      rerender(sheet("https://example.test/invite/general/e2"));
      await flush();
      expect(container.querySelector("img")).toBeNull();
      expect(container.textContent).toContain(ar.errorWhy);
      expect(buttonByText(container, ar.tryAgain)).toBeTruthy();
    } finally {
      cleanup();
    }
  });
});
