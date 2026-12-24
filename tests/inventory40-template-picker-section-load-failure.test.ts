/**
 * TemplatePicker + TemplatesSection load-failure honesty
 * (Inventory40 lane A — named residuals from Inventory39, whose
 * HomeTemplates fix left these two siblings behind).
 *
 * Audit findings pinned here:
 * - Both components threw the raw internal string
 *   "template load failed" for a single-template load (picker
 *   pre-select/apply + preview, section preview) and rendered it
 *   through translateKnownMessage: EN showed the raw string, AR
 *   showed the generic error — neither named a load failure and
 *   neither offered an in-place retry.
 * - The picker list failure was a bare sentence with no retry,
 *   silent entirely for anonymous visitors, and a malformed 200
 *   (`{}`) read as "No templates yet." with the starters gone.
 * - The section list had a retry, but a malformed 200 read as the
 *   empty library, and a refresh failure (after save/rename/
 *   delete) hid the known list behind skeleton/error instead of
 *   retaining it with the failure named.
 * - templatesSaveName, the rename-confirm button, said the noun
 *   "Template name" / "اسم القالب" instead of the action its key
 *   and its busy pair (pendingSavingName) name: save the name.
 *
 * Pins: every load failure is LoadFailedNotice + Try again in
 * place (EN + AR, existing dict keys only), never empty and never
 * the raw string; known lists are retained on refresh failure;
 * malformed 200 is a load failure; the anonymous-private 404
 * keeps its sign-in guidance (characterisation). jsdom pattern as
 * tests/home-templates-design-directions-silent-failure.test.ts.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

import { getDict } from "@/lib/i18n";
import type { TemplateSummary } from "@/lib/shared/template-types";
import type { VenueTheme } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
type JsdomWindow = Window & {
  close(): void;
  HTMLInputElement: typeof HTMLInputElement;
  Event: typeof Event;
  history: History;
};
type JsdomModule = {
  JSDOM: new (html?: string, options?: Record<string, unknown>) => { window: JsdomWindow };
};
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
if (!jsdomMod) throw new Error("jsdom is required for this test file");
const dom = new jsdomMod.JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3107/events/new",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const TemplatePicker = (await import("@/components/TemplatePicker")).default;
const TemplatesSection = (
  await import("@/components/dashboard/TemplatesSection")
).default;
const { LanguageProvider } = await import("@/components/LanguageProvider");

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const okJson = (body: unknown): Resp => ({
  ok: true, status: 200, json: async () => body,
});
const failStatus = (status: number, body: unknown = {}): Resp => ({
  ok: false, status, json: async () => body,
});
type Handler = (url: string, method: string) => Promise<Resp>;

function stubFetch(handlers: Handler[]) {
  const calls: string[] = [];
  const queue = [...handlers];
  const fetchFn = vi.fn(async (url: unknown, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${String(url)}`);
    const next = queue.shift();
    if (!next) throw new Error("unexpected extra fetch");
    return next(String(url), method);
  });
  vi.stubGlobal("fetch", fetchFn);
  return { calls, fetchFn };
}
afterEach(() => {
  vi.unstubAllGlobals();
  dom.window.history.replaceState(null, "", "/events/new");
});

async function flush() {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
}
function render(node: React.ReactNode, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const paint = (nextLang: "en" | "ar", nextNode: React.ReactNode) =>
    act(() => {
      root.render(React.createElement(
        LanguageProvider,
        { initialLang: nextLang, initialDict: getDict(nextLang) },
        nextNode,
      ));
    });
  paint(lang, node);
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
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text,
  );
const buttonContaining = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.includes(text),
  );
async function click(el: HTMLElement | undefined) {
  expect(el).toBeTruthy();
  await act(async () => el!.click());
  await flush();
}
function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    dom.window.HTMLInputElement.prototype, "value",
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}

const summary = (name: string): TemplateSummary => ({
  id: "tpl-1",
  name,
  sourceEventId: null,
  sourceEventName: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  venueName: null,
  venueId: null,
  tables: 0,
  seats: 0,
  meals: [],
  mealsAr: [],
  linkMode: "private",
  pickMode: "instant",
  seatCap: null,
  doorMode: "qr",
  rulesCarried: 0,
  rulesNotCarried: 0,
} as TemplateSummary);

const snapshot = {
  hall: null,
  mealOptions: [],
  mealOptionsAr: [],
  linkMode: "private",
  generalOpen: false,
  seatCap: null,
  pickMode: "instant",
  autoApproveClean: false,
  inviteText: null,
  customQuestions: [],
  themeOverride: null,
  approvalExpectation: null,
  doorMode: "qr",
};

const listOk = (names: string[]): Handler =>
  async () => okJson({ templates: names.map(summary), builtins: [] });

function pickerNode(onSelect = vi.fn(), signedIn = true) {
  return {
    onSelect,
    node: React.createElement(TemplatePicker, {
      onSelect,
      selectedId: null,
      onClear: () => {},
      signedIn,
    }),
  };
}

const theme = { gold: "#C9A227", burgundy: "#6D1A2D" } as unknown as VenueTheme;
function sectionNode() {
  return React.createElement(TemplatesSection, {
    eventId: "evt-1",
    eventName: "Annual dinner",
    theme,
  });
}

/* ---------------------------------------------------------------- */
/* TemplatePicker                                                    */
/* ---------------------------------------------------------------- */

describe("TemplatePicker list load failure is named, retryable, never empty", () => {
  it("EN: list 500 — load-failed + Try again, no 'No templates yet'; retry lands the list", async () => {
    const { calls } = stubFetch([
      async () => failStatus(500),
      listOk(["Garden hall"]),
    ]);
    const { node } = pickerNode();
    const { container, cleanup } = render(node, "en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain(en.templatesPickNone);
      await click(buttonByText(container, en.tryAgain));
      expect(calls).toEqual([
        "GET /api/templates?builtins=1",
        "GET /api/templates?builtins=1",
      ]);
      expect(container.textContent).toContain("Garden hall");
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });

  it("AR: malformed list 200 ({}) is a load failure, never the empty list, never raw English", async () => {
    stubFetch([async () => okJson({})]);
    const { node } = pickerNode();
    const { container, cleanup } = render(node, "ar");
    try {
      await flush();
      const ar = getDict("ar");
      expect(container.textContent).toContain(ar.loadFailedTitle);
      expect(container.textContent).not.toContain(ar.templatesPickNone);
      expect(container.textContent).not.toContain("template load failed");
      expect(buttonByText(container, ar.tryAgain)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("EN: anonymous list failure is named too, sign-in path kept below it", async () => {
    stubFetch([async () => failStatus(503)]);
    const { node } = pickerNode(vi.fn(), false);
    const { container, cleanup } = render(node, "en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(buttonByText(container, en.tryAgain)).toBeTruthy();
      expect(container.textContent).toContain(en.templatesPickSignIn);
    } finally { cleanup(); }
  });

  it("refresh failure after a known list (language switch refetch) retains the rows, names the failure, retry lands the new list", async () => {
    stubFetch([
      listOk(["Garden hall"]),
      async () => failStatus(500),            // refetch on language switch
      listOk(["Garden hall 2027"]),           // retry
    ]);
    const { node } = pickerNode();
    const { container, rerender, cleanup } = render(node, "en");
    try {
      await flush();
      expect(container.textContent).toContain("Garden hall");
      rerender("ar", node);
      await flush();
      const ar = getDict("ar");
      // Known rows stay; the list no longer pretends fresh.
      expect(container.textContent).toContain("Garden hall");
      expect(container.textContent).toContain(ar.loadFailedTitle);
      expect(container.textContent).not.toContain(ar.templatesPickNone);
      await click(buttonByText(container, ar.tryAgain));
      expect(container.textContent).toContain("Garden hall 2027");
      expect(container.textContent).not.toContain(ar.loadFailedTitle);
    } finally { cleanup(); }
  });
});

describe("TemplatePicker single-template load failure is never the raw string", () => {
  it("EN: preview 500 — load-failed + Try again in place, row retained, retry opens the preview", async () => {
    const { calls } = stubFetch([
      listOk(["Garden hall"]),
      async () => failStatus(500),            // preview GET
      async () => okJson({ template: { name: "Garden hall", snapshot } }),
    ]);
    const { node } = pickerNode();
    const { container, cleanup } = render(node, "en");
    try {
      await flush();
      const en = getDict("en");
      await click(buttonContaining(container, "Garden hall"));
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain("template load failed");
      expect(container.textContent).toContain("Garden hall");
      await click(buttonByText(container, en.tryAgain));
      expect(calls).toEqual([
        "GET /api/templates?builtins=1",
        "GET /api/templates/tpl-1",
        "GET /api/templates/tpl-1",
      ]);
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });

  it("AR: ?template= pre-select 500 — Arabic load-failed + retry, no raw English; retry applies the snapshot", async () => {
    dom.window.history.replaceState(
      null, "", "/events/new?template=tpl-9&fromEvent=evt-1",
    );
    const { calls } = stubFetch([
      listOk([]),
      async () => failStatus(500),            // pre-select GET
      async () => okJson({ template: { name: "Garden hall", snapshot } }),
    ]);
    const { node, onSelect } = pickerNode();
    const { container, cleanup } = render(node, "ar");
    try {
      await flush();
      const ar = getDict("ar");
      expect(container.textContent).toContain(ar.loadFailedTitle);
      expect(container.textContent).not.toContain("template load failed");
      expect(onSelect).not.toHaveBeenCalled();
      await click(buttonByText(container, ar.tryAgain));
      expect(calls[2]).toBe("GET /api/templates/tpl-9?eventId=evt-1");
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect.mock.calls[0][1]).toBe("tpl-9");
      expect(container.textContent).not.toContain(ar.loadFailedTitle);
    } finally { cleanup(); }
  });

  it("characterisation: anonymous pre-select 404 keeps the sign-in guidance, not a load failure", async () => {
    dom.window.history.replaceState(null, "", "/events/new?template=tpl-9");
    stubFetch([
      listOk([]),
      async () => failStatus(404),
    ]);
    const { node, onSelect } = pickerNode(vi.fn(), false);
    const { container, cleanup } = render(node, "en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(en.templatesNeedsSignIn);
      expect(container.textContent).not.toContain(en.loadFailedTitle);
      expect(onSelect).not.toHaveBeenCalled();
    } finally { cleanup(); }
  });
});

/* ---------------------------------------------------------------- */
/* TemplatesSection                                                  */
/* ---------------------------------------------------------------- */

describe("TemplatesSection list load failure is named, retryable, never empty", () => {
  it("EN: first load 500 — load-failed + Try again, no empty-library claim; retry lands the list", async () => {
    stubFetch([
      async () => failStatus(500),
      async () => okJson({ templates: [summary("Garden hall")] }),
    ]);
    const { container, cleanup } = render(sectionNode(), "en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain(en.templatesEmpty);
      await click(buttonByText(container, en.tryAgain));
      expect(container.textContent).toContain("Garden hall");
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });

  it("AR: malformed first load 200 ({}) is a load failure, never the empty library", async () => {
    stubFetch([async () => okJson({})]);
    const { container, cleanup } = render(sectionNode(), "ar");
    try {
      await flush();
      const ar = getDict("ar");
      expect(container.textContent).toContain(ar.loadFailedTitle);
      expect(container.textContent).not.toContain(ar.templatesEmpty);
      expect(buttonByText(container, ar.tryAgain)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("EN: rename saved, refresh 500 — known list retained with the failure named; retry lands the new name", async () => {
    const { calls } = stubFetch([
      async () => okJson({ templates: [summary("Garden hall")] }),
      async () => okJson({}),                 // PATCH rename
      async () => failStatus(500),            // refresh
      async () => okJson({ templates: [summary("Garden hall 2027")] }),
    ]);
    const { container, cleanup } = render(sectionNode(), "en");
    try {
      await flush();
      const en = getDict("en");
      await click(buttonByText(container, en.templatesRename));
      const input = [...container.querySelectorAll("input")].find(
        (i) => i.value === "Garden hall",
      );
      expect(input).toBeTruthy();
      setInputValue(input as HTMLInputElement, "Garden hall 2027");
      await click(buttonByText(container, en.templatesSaveName));
      expect(calls.map((c) => c.split(" ")[0])).toEqual([
        "GET", "PATCH", "GET",
      ]);
      // The row we know stays, but the list no longer pretends fresh.
      expect(container.textContent).toContain("Garden hall");
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain(en.templatesEmpty);
      await click(buttonByText(container, en.tryAgain));
      expect(container.textContent).toContain("Garden hall 2027");
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });

  it("EN: preview 500 — load-failed + Try again in place, never the raw string, row retained; retry opens the preview", async () => {
    stubFetch([
      async () => okJson({ templates: [summary("Garden hall")] }),
      async () => failStatus(500),            // preview GET
      async () => okJson({ template: { snapshot } }),
    ]);
    const { container, cleanup } = render(sectionNode(), "en");
    try {
      await flush();
      const en = getDict("en");
      await click(buttonByText(container, en.templatesPreviewTitle));
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain("template load failed");
      expect(container.textContent).toContain("Garden hall");
      await click(buttonByText(container, en.tryAgain));
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });
});

describe("templatesSaveName says the action, in both languages", () => {
  it("the rename-confirm copy is the verb its key names, paired with pendingSavingName", () => {
    expect(getDict("en").templatesSaveName).toBe("Save name");
    expect(getDict("ar").templatesSaveName).toBe("احفظ الاسم");
  });
});
