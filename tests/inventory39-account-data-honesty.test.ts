/**
 * Inventory39 lane C — AccountDataPanel silent-failure honesty +
 * organizer cohesion sibling (SettingsHallSection locked-map flow).
 *
 * AccountDataPanel defects proven here:
 *  - the erasure preview load failed silently (HTTP error and
 *    network throw alike): the panel looked merely unopened, so a
 *    failed load read as "nothing to see" instead of "try again";
 *  - export / erasure-request / cancel had try/finally with no
 *    catch: a network throw was an unhandled rejection and the
 *    organizer saw nothing at all — no failure, in either language;
 *  - after a recorded request whose preview refresh then failed,
 *    the stale preview stood with no word that it may be stale.
 * Already honest and pinned as-is: an HTTP refusal (wrong password)
 * shows its named notice and never a success line; the request
 * success copy says nothing is deleted yet.
 *
 * SettingsHallSection sibling (same honesty class, one file):
 *  - a locked-map edit whose consequence preview failed fell
 *    through to the direct save — which sends confirmLocked — so
 *    the edit applied without the organizer ever seeing who loses
 *    their seat; and a failed apply discarded the reviewed plan;
 *  - undoEdit failed silently (no catch, !ok ignored).
 * That section needs the lazy venue editor + a full settings
 * fixture to render, so its pins are source-level, in the style of
 * tests/webhook-section-silent-failure.test.ts.
 *
 * jsdom render pattern as tests/organizer-silent-load-siblings.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { readFileSync } from "node:fs";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/lib/host-client", () => ({
  hostFetch: vi.fn(),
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
  url: "http://localhost:3107/home/profile",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const AccountDataPanel = (
  await import("@/app/home/profile/AccountDataPanel")
).default;

const preview = (pending = false) => ({
  counts: { events: 2, guests: 30, halls: 1, templates: 0 },
  blockers: [],
  pendingRequest: pending ? { id: "req-1" } : null,
});
const okJson = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const httpFail = (status: number, code?: string) =>
  Promise.resolve({ ok: false, status, json: async () => ({ code }) });
const netFail = () => Promise.reject(new Error("network down"));

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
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
        children: React.createElement(AccountDataPanel),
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
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text,
  );
const alertText = (c: HTMLElement) =>
  [...c.querySelectorAll('[role="alert"]')]
    .map((n) => n.textContent ?? "")
    .join(" ");
async function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, "value",
  )!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await flush();
}
const passwordInputs = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLInputElement>('input[type="password"]')];

describe("AccountDataPanel preview load honesty", () => {
  it("HTTP failure is a load-failed alert with retry, not an unopened panel; retry recovers with counts + units (EN)", async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => httpFail(500, "INTERNAL_ERROR"))
      .mockImplementationOnce(() => okJson(preview()));
    globalThis.fetch = fetchMock as never;
    const { container, cleanup } = render("en");
    try {
      await flush();
      expect(alertText(container)).toContain(getDict("en").loadFailedTitle);
      // A failed load never reads as zero data.
      expect(container.textContent).not.toContain("0 events");
      const retry = buttonByText(container, getDict("en").tryAgain);
      expect(retry).toBeTruthy();
      await act(async () => retry!.click());
      await flush();
      expect(alertText(container)).toBe("");
      expect(container.textContent).toContain(
        `2 ${getDict("en").accountDataPreviewEvents}`,
      );
      expect(container.textContent).toContain(
        `30 ${getDict("en").accountDataPreviewGuests}`,
      );
    } finally { cleanup(); }
  });

  it("network failure on load says so in Arabic, with no English leak (AR)", async () => {
    globalThis.fetch = vi.fn(() => netFail()) as never;
    const { container, cleanup } = render("ar");
    try {
      await flush();
      expect(alertText(container)).toContain(getDict("ar").loadFailedTitle);
      expect(alertText(container)).not.toContain(getDict("en").loadFailedTitle);
      expect(buttonByText(container, getDict("ar").tryAgain)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("request recorded but refresh fails: success stays, stale preview is flagged, known counts retained", async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => okJson(preview())) // initial load
      .mockImplementationOnce(() => okJson({ request: { id: "r1" } })) // POST request (real erasure contract)
      .mockImplementationOnce(() => netFail()); // refresh
    globalThis.fetch = fetchMock as never;
    const { container, cleanup } = render("en");
    try {
      await flush();
      await typeInto(passwordInputs(container)[1], "secret-pw");
      const box = container.querySelector<HTMLInputElement>(
        'input[type="checkbox"]',
      )!;
      await act(async () => box.click());
      await flush();
      await act(async () =>
        buttonByText(container, getDict("en").accountDataRequestButton)!.click());
      await flush();
      // The request WAS recorded — that truth stands, and it never
      // claims anything is deleted yet.
      expect(container.textContent).toContain(getDict("en").accountDataRequested);
      // But the preview under it could not refresh: say so, and
      // keep the last known counts instead of blanking them.
      expect(alertText(container)).toContain(getDict("en").loadFailedTitle);
      expect(container.textContent).toContain(
        `30 ${getDict("en").accountDataPreviewGuests}`,
      );
    } finally { cleanup(); }
  });
});

describe("AccountDataPanel action failure honesty", () => {
  it("export network throw: honest alert, no download claim, password kept for retry (EN)", async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => okJson(preview()))
      .mockImplementationOnce(() => netFail());
    globalThis.fetch = fetchMock as never;
    const { container, cleanup } = render("en");
    try {
      await flush();
      await typeInto(passwordInputs(container)[0], "secret-pw");
      const button = buttonByText(
        container, getDict("en").accountDataExportButton,
      )!;
      await act(async () => button.click());
      await flush();
      expect(alertText(container)).toContain(getDict("en").errorTitle);
      expect(container.textContent)
        .not.toContain(getDict("en").accountDataExportDone);
      expect(passwordInputs(container)[0].value).toBe("secret-pw");
      expect(button.disabled).toBe(false);
    } finally { cleanup(); }
  });

  it("erasure request network throw: honest alert in Arabic, no recorded claim, form kept (AR)", async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => okJson(preview()))
      .mockImplementationOnce(() => netFail());
    globalThis.fetch = fetchMock as never;
    const { container, cleanup } = render("ar");
    try {
      await flush();
      await typeInto(passwordInputs(container)[1], "secret-pw");
      const box = container.querySelector<HTMLInputElement>(
        'input[type="checkbox"]',
      )!;
      await act(async () => box.click());
      await flush();
      await act(async () =>
        buttonByText(container, getDict("ar").accountDataRequestButton)!.click());
      await flush();
      expect(alertText(container)).toContain(getDict("ar").errorTitle);
      expect(container.textContent)
        .not.toContain(getDict("ar").accountDataRequested);
      expect(passwordInputs(container)[1].value).toBe("secret-pw");
      expect(box.checked).toBe(true);
    } finally { cleanup(); }
  });

  it("cancel network throw: honest alert, pending request still shown, no cancelled claim", async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => okJson(preview(true)))
      .mockImplementationOnce(() => netFail());
    globalThis.fetch = fetchMock as never;
    const { container, cleanup } = render("en");
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").accountDataPending);
      await act(async () =>
        buttonByText(container, getDict("en").accountDataCancelButton)!.click());
      await flush();
      expect(alertText(container)).toContain(getDict("en").errorTitle);
      expect(container.textContent)
        .not.toContain(getDict("en").accountDataCancelled);
      expect(container.textContent).toContain(getDict("en").accountDataPending);
    } finally { cleanup(); }
  });

  it("already honest: wrong-password HTTP refusal names itself, never a success line", async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => okJson(preview()))
      .mockImplementationOnce(() => httpFail(403, "PASSWORD_CONFIRM_FAILED"));
    globalThis.fetch = fetchMock as never;
    const { container, cleanup } = render("en");
    try {
      await flush();
      await typeInto(passwordInputs(container)[0], "wrong-pw");
      await act(async () =>
        buttonByText(container, getDict("en").accountDataExportButton)!.click());
      await flush();
      expect(alertText(container))
        .toContain(getDict("en").errPasswordConfirmTitle);
      expect(container.textContent)
        .not.toContain(getDict("en").accountDataExportDone);
    } finally { cleanup(); }
  });
});

describe("SettingsHallSection locked-map honesty (source pins)", () => {
  const src = readFileSync(
    "src/components/settings/SettingsHallSection.tsx", "utf8",
  );

  it("a failed consequence preview never falls through to the direct (confirmLocked) save", () => {
    expect(src).not.toContain("fall through to the direct save");
    // The preview branch must bail with a visible error before any
    // saveMap call can run for a locked layout.
    const editorDone = src.slice(
      src.indexOf("async function onEditorDone"),
      src.indexOf("async function applyPending"),
    );
    expect(editorDone).toContain("setMapError");
    expect(editorDone).not.toMatch(/catch \{[^}]*\}\s*void saveMap/);
  });

  it("a failed apply keeps the reviewed plan for retry; only success clears it", () => {
    const apply = src.slice(
      src.indexOf("async function applyPending"),
      src.indexOf("async function undoEdit"),
    );
    expect(apply).toMatch(/if \(!result\) return;/);
  });

  it("undo failure is said out loud and keeps the undo offer", () => {
    const undo = src.slice(
      src.indexOf("async function undoEdit"),
      src.indexOf("return (", src.indexOf("async function undoEdit")),
    );
    expect(undo).toContain("catch");
    expect(undo).toContain("setMapError");
    // Undo facts clear only on a confirmed ok with the real
    // restored list in the body (malformed 200 keeps the offer).
    expect(undo).toMatch(/if \(!res\.ok \|\| !Array\.isArray\(data\?\.restored\)\)/);
    expect(undo.indexOf("setUndoFacts(null)")).toBeGreaterThan(
      undo.indexOf("data?.restored"));
  });
});
