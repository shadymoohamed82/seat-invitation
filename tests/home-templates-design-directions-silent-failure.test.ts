/**
 * HomeTemplates + DesignDirectionsPanel silent-failure honesty
 * (Inventory39 lane B).
 *
 * Audit findings pinned here:
 * HomeTemplates — the post-rename/delete reload swallowed every
 * failure (`void err`): the stale list presented as fresh with no
 * notice and no retry, and a malformed 200 (`{}`) wiped the list
 * to `[]`, so the section vanished as if the account had no
 * templates. The preview load failure showed the raw internal
 * string "template load failed" in EN (generic in AR) with no
 * in-place retry. Rename/delete failure itself was already honest
 * (TemplateManageActions alert) — characterised, not changed.
 *
 * DesignDirectionsPanel — every load failure (503 store down,
 * 429, 404, network) read as "sign in needed", and a refresh
 * failure after a known head hid the known version behind that
 * same sign-in claim. A malformed 200 (`{}`) read as "no saved
 * version yet" / "no direction fits" — failure dressed as empty.
 * Asking for directions failing showed designSaveFailed ("that
 * design version could not be saved") though nothing was being
 * saved. Save/apply failure copy was already honest — kept.
 *
 * Pins: load failure is LoadFailedNotice + Try again in place
 * (EN + AR, existing dict keys only), never empty/sign-in; known
 * data is retained on refresh failure with the failure named;
 * only 401/403 reads as sign-in; ask failure uses the generic
 * error trio, save/apply keep designSaveFailed, and the original
 * action stays as the retry. jsdom pattern as
 * tests/prepared-room-retry-stale.test.ts.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

import { getDict } from "@/lib/i18n";
import { proposeDesigns } from "@/lib/agent-design";
import { publishAiDesignApplied } from "@/lib/ai-panel-bridge";
import { emptyWeddingFilm } from "@/lib/shared/wedding-film";
import type { TemplateSummary } from "@/lib/shared/template-types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
type JsdomWindow = Window & {
  close(): void;
  HTMLInputElement: typeof HTMLInputElement;
  Event: typeof Event;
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
  url: "http://localhost:3107/home",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const HomeTemplates = (await import("@/app/home/HomeTemplates")).default;
const DesignDirectionsPanel = (
  await import("@/components/settings/DesignDirectionsPanel")
).default;
const { LanguageProvider } = await import("@/components/LanguageProvider");

type Resp = { ok: boolean; status: number; json: () => Promise<unknown> };
const okJson = (body: unknown): Resp => ({
  ok: true, status: 200, json: async () => body,
});
const failStatus = (status: number, body: unknown = {}): Resp => ({
  ok: false, status, json: async () => body,
});
type Handler = () => Promise<Resp>;

function stubFetch(handlers: Handler[]) {
  const calls: string[] = [];
  const queue = [...handlers];
  const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
    calls.push(init?.method ?? "GET");
    const next = queue.shift();
    if (!next) throw new Error("unexpected extra fetch");
    return next();
  });
  vi.stubGlobal("fetch", fetchFn);
  return { calls, fetchFn };
}
afterEach(() => { vi.unstubAllGlobals(); });

async function flush() {
  await act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
}
function render(node: React.ReactNode, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(React.createElement(
      LanguageProvider,
      { initialLang: lang, initialDict: getDict(lang) },
      node,
    ));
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

/* ---------------------------------------------------------------- */
/* HomeTemplates                                                     */
/* ---------------------------------------------------------------- */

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

function renderHome(lang: "en" | "ar" = "en") {
  return render(
    React.createElement(HomeTemplates, {
      templates: [summary("Garden hall")],
      dict: getDict(lang),
      lang,
    }),
    lang,
  );
}

async function renameTo(container: HTMLElement, lang: "en" | "ar", name: string) {
  const dict = getDict(lang);
  await click(buttonByText(container, dict.templatesRename));
  const input = container.querySelector("input");
  expect(input).toBeTruthy();
  setInputValue(input as HTMLInputElement, name);
  await click(buttonByText(container, dict.templatesSaveName));
}

describe("HomeTemplates reload failure never reads as fresh or empty", () => {
  it("EN: rename saved, reload 500 — known list kept, failure named, Try again lands the new name", async () => {
    const { calls } = stubFetch([
      async () => okJson({ template: summary("Garden hall") }), // PATCH rename (real API shape)
      async () => failStatus(500),                  // reload
      async () => okJson({ templates: [summary("Garden hall 2027")] }),
    ]);
    const { container, cleanup } = renderHome("en");
    try {
      const en = getDict("en");
      await renameTo(container, "en", "Garden hall 2027");
      // The row we know stays, but the list no longer pretends fresh.
      expect(container.textContent).toContain("Garden hall");
      expect(container.textContent).toContain(en.loadFailedTitle);
      const retry = buttonByText(container, en.tryAgain);
      expect(retry).toBeTruthy();
      await click(retry);
      expect(calls).toEqual(["PATCH", "GET", "GET"]);
      expect(container.textContent).toContain("Garden hall 2027");
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });

  it("AR: malformed reload 200 ({}) does not wipe the section into 'no templates'", async () => {
    stubFetch([
      async () => okJson({ template: summary("Garden hall") }), // PATCH rename (real API shape)
      async () => okJson({}),                       // reload, no templates key
    ]);
    const { container, cleanup } = renderHome("ar");
    try {
      const ar = getDict("ar");
      await renameTo(container, "ar", "قاعة الحديقة");
      expect(container.textContent).toContain("Garden hall");
      // Design42 S5: the visible «قوالبي» title lives on the
      // account-home asset row (page.tsx); the section keeps it as
      // its accessible name — identity not wiped, not duplicated.
      expect(container.querySelector("section")?.getAttribute("aria-label"))
        .toBe(ar.homeTemplatesTitle);
      expect(container.textContent).toContain(ar.loadFailedTitle);
      expect(buttonByText(container, ar.tryAgain)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("preview load failure is the load-failed notice + retry, never the raw internal string", async () => {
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
    const { calls } = stubFetch([
      async () => failStatus(500),                  // preview GET
      async () => okJson({ template: { snapshot } }),
    ]);
    const { container, cleanup } = renderHome("en");
    try {
      const en = getDict("en");
      await click(buttonByText(container, en.templatesPreviewTitle));
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain("template load failed");
      // The row itself is untouched by the preview failure.
      expect(container.textContent).toContain("Garden hall");
      await click(buttonByText(container, en.tryAgain));
      expect(calls).toEqual(["GET", "GET"]);
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });

  it("characterisation: rename failure itself is already honest in place, list kept, no reload attempted", async () => {
    const { calls } = stubFetch([
      async () => failStatus(500, { error: "Could not rename." }),
    ]);
    const { container, cleanup } = renderHome("en");
    try {
      const en = getDict("en");
      await renameTo(container, "en", "Garden hall 2027");
      expect(calls).toEqual(["PATCH"]);
      expect(container.textContent).toContain("Garden hall");
      expect(container.querySelector('[role="alert"]')?.textContent)
        .toBeTruthy();
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });
});

/* ---------------------------------------------------------------- */
/* DesignDirectionsPanel                                             */
/* ---------------------------------------------------------------- */

const headDoc = {
  v: 1,
  occasion: "wedding",
  patternId: null,
  shape: null,
  theme: null,
  film: emptyWeddingFilm(),
};
const headBody = (revision: number) => ({
  revisions: [],
  head: { revision, source: "human", doc: headDoc },
});

function renderPanel(lang: "en" | "ar" = "en") {
  return render(
    React.createElement(DesignDirectionsPanel, {
      eventId: "evt-1",
      occasion: "wedding",
      film: emptyWeddingFilm(),
      eventName: "Nour and Menna",
      eventDate: "",
      venueLine: "",
      onCatalogueDesign: () => {},
    }),
    lang,
  );
}

describe("DesignDirectionsPanel load failure is not sign-in and not empty", () => {
  it("EN: first load 503 — load-failed + Try again, no sign-in claim, no 'save first version'; retry lands the real empty head", async () => {
    const { calls } = stubFetch([
      async () => failStatus(503),
      async () => okJson({ revisions: [], head: null }),
    ]);
    const { container, cleanup } = renderPanel("en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain(en.designSignInNeeded);
      expect(container.textContent).not.toContain(en.designSaveFirstVersion);
      await click(buttonByText(container, en.tryAgain));
      expect(calls).toEqual(["GET", "GET"]);
      expect(container.textContent).not.toContain(en.loadFailedTitle);
      expect(buttonByText(container, en.designSaveFirstVersion)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("AR: first load 403 still reads as sign-in (account-owned versions), not a load failure", async () => {
    stubFetch([async () => failStatus(403)]);
    const { container, cleanup } = renderPanel("ar");
    try {
      await flush();
      const ar = getDict("ar");
      expect(container.textContent).toContain(ar.designSignInNeeded);
      expect(container.textContent).not.toContain(ar.loadFailedTitle);
      expect(buttonByText(container, ar.designSaveFirstVersion)).toBeFalsy();
    } finally { cleanup(); }
  });

  it("EN: malformed first load 200 ({}) is a load failure, never 'no saved version yet'", async () => {
    stubFetch([async () => okJson({})]);
    const { container, cleanup } = renderPanel("en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(buttonByText(container, en.designSaveFirstVersion)).toBeFalsy();
      expect(buttonByText(container, en.tryAgain)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("refresh failure after a known head keeps the version + controls, names the failure, retry lands the new head", async () => {
    const { calls } = stubFetch([
      async () => okJson(headBody(2)),              // first load
      async () => { throw new Error("network down"); }, // teddy refresh
      async () => okJson(headBody(3)),              // retry
    ]);
    const { container, cleanup } = renderPanel("en");
    try {
      await flush();
      const en = getDict("en");
      expect(container.textContent).toContain(
        en.designVersionLine.replace("{version}", "2"),
      );
      await act(async () => {
        publishAiDesignApplied({ eventId: "evt-1", patternId: "p-1", catalogueId: null });
      });
      await flush();
      // Known data retained; failure named; no sign-in claim and no
      // unconfirmed "saved as your new version" success claim.
      expect(container.textContent).toContain(
        en.designVersionLine.replace("{version}", "2"),
      );
      expect(buttonByText(container, en.designDirectionsAsk)).toBeTruthy();
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).not.toContain(en.designSignInNeeded);
      expect(container.textContent).not.toContain(en.designApplied);
      await click(buttonByText(container, en.tryAgain));
      expect(calls).toEqual(["GET", "GET", "GET"]);
      expect(container.textContent).toContain(
        en.designVersionLine.replace("{version}", "3"),
      );
      expect(container.textContent).not.toContain(en.loadFailedTitle);
    } finally { cleanup(); }
  });
});

describe("DesignDirectionsPanel save / ask / apply failure honesty", () => {
  it("ask failure is the generic error, never 'could not be saved' and never the empty-directions claim; head + Ask retry kept", async () => {
    stubFetch([
      async () => okJson(headBody(2)),
      async () => failStatus(500),                  // directions POST
    ]);
    const { container, cleanup } = renderPanel("en");
    try {
      await flush();
      const en = getDict("en");
      await click(buttonByText(container, en.designDirectionsAsk));
      expect(container.textContent).toContain(en.errorTitle);
      expect(container.textContent).not.toContain(en.designSaveFailed);
      expect(container.textContent).not.toContain(en.designDirectionsEmpty);
      expect(container.textContent).toContain(
        en.designVersionLine.replace("{version}", "2"),
      );
      expect(buttonByText(container, en.designDirectionsAsk)).toBeTruthy();
    } finally { cleanup(); }
  });

  it("ask malformed 200 ({}) is a failure, not 'no direction fits'; a real empty list still says so", async () => {
    stubFetch([
      async () => okJson(headBody(2)),
      async () => okJson({}),                       // no directions key
      async () => okJson({ headRevision: 2, directions: [] }),
    ]);
    const { container, cleanup } = renderPanel("en");
    try {
      await flush();
      const en = getDict("en");
      await click(buttonByText(container, en.designDirectionsAsk));
      expect(container.textContent).toContain(en.errorTitle);
      expect(container.textContent).not.toContain(en.designDirectionsEmpty);
      await click(buttonByText(container, en.designDirectionsAsk));
      expect(container.textContent).toContain(en.designDirectionsEmpty);
      expect(container.textContent).not.toContain(en.errorTitle);
    } finally { cleanup(); }
  });

  it("AR characterisation: save-first failure keeps designSaveFailed in place and the button to retry", async () => {
    stubFetch([
      async () => okJson({ revisions: [], head: null }),
      async () => failStatus(500),                  // save POST
    ]);
    const { container, cleanup } = renderPanel("ar");
    try {
      await flush();
      const ar = getDict("ar");
      await click(buttonByText(container, ar.designSaveFirstVersion));
      expect(container.textContent).toContain(ar.designSaveFailed);
      expect(buttonByText(container, ar.designSaveFirstVersion)).toBeTruthy();
      expect(container.textContent).not.toContain(ar.designApplied);
    } finally { cleanup(); }
  });

  it("apply failure keeps the confirm + designSaveFailed, claims no success, head unchanged", async () => {
    const proposal = proposeDesigns({
      occasion: "wedding", mood: "romantic", formality: "formal",
      currentDesignId: "arch-ivory",
    })[0];
    stubFetch([
      async () => okJson(headBody(2)),
      async () => okJson({
        headRevision: 2,
        directions: [{ proposal, confirmHash: "hash-1" }],
      }),
      async () => failStatus(409),                  // apply POST refused
    ]);
    const { container, cleanup } = renderPanel("en");
    try {
      await flush();
      const en = getDict("en");
      await click(buttonByText(container, en.designDirectionsAsk));
      const pick = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.includes(en.designDirectionApply),
      );
      await click(pick);
      // Confirm step: the apply button inside the confirm group.
      const confirm = container.querySelector('[role="group"]');
      expect(confirm).toBeTruthy();
      const applyBtn = [...confirm!.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === en.designDirectionApply,
      );
      await click(applyBtn);
      expect(container.textContent).toContain(en.designSaveFailed);
      expect(container.textContent).not.toContain(en.designApplied);
      expect(container.textContent).toContain(
        en.designVersionLine.replace("{version}", "2"),
      );
      // Confirm stays open so the same apply can be retried.
      expect(container.querySelector('[role="group"]')).toBeTruthy();
    } finally { cleanup(); }
  });
});
