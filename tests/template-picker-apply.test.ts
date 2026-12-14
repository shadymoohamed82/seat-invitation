/**
 * Step 1 (integration round) — TemplatePicker apply-in-place.
 *
 * WHAT THIS FILE PROVES (jsdom, mocked fetch — same in-file jsdom
 * pattern as tests/template-picker-401.test.ts):
 * - Step 6 (E P4): a row tap EXPANDS the inline preview ("What's
 *   inside" + "Use this setup") and does NOT apply; the second tap
 *   ("Use this setup") applies, and the banner NAMES the template
 *   (not the generic copy), with Clear undoing in place;
 * - a starter row tap previews + applies through the same fetch
 *   path and the banner names the starter in the current language
 *   (Step 5, D3);
 * - a ?template= pre-select of a template IN the account list names
 *   it too;
 * - a ?template= pre-select of a secret-link template NOT in the
 *   list still shows the banner (the old silent case) — the name
 *   comes from the fetch, the hall-less-ness from the snapshot;
 * - an anonymous ?template= 404 shows sign-in / host-link guidance,
 *   NOT the generic error;
 * - the anonymous box has a real sign-in action (a link to /home);
 * - last-write-wins: a slow pre-select resolving after a row tap
 *   cannot clobber the tap;
 * - a hall-less template gets the named no-hall banner copy.
 *
 * ENVIRONMENT: same as template-picker-401.test.ts — jsdom is
 * installed `--no-save` on this machine only (NOT a declared
 * devDependency), so on a fresh `npm ci` (CI included) the import
 * resolves to null and every test in this file SKIPS instead of
 * failing the suite.
 */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import React, { act, type ComponentType } from "react";
import type { Root } from "react-dom/client";

// S-16: this file renders TemplatePicker bare (no <LanguageProvider>);
// useLang falls back to the REGISTERED English dict, and this
// side-effect import is what registers it (the server module
// registers both languages at import). Test-only: production renders
// always go through the provider in layout.tsx.
import "@/lib/i18n";
import type { TemplateSnapshot } from "@/features/templates";

// Vitest/esbuild compiles JSX with the classic runtime
// (React.createElement) while Next uses the automatic one — the
// components intentionally import no React. Expose it globally for
// this render test only; production is unaffected.
Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (
    html?: string,
    options?: Record<string, unknown>,
  ) => { window: JsdomWindow };
};

const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
const HAS_JSDOM = jsdomMod !== null;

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
    // Keep Node's navigator — non-fatal either way.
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
let TemplatePicker: ComponentType<{
  onSelect: (snapshot: TemplateSnapshot, id: string) => void;
  selectedId: string | null;
  onClear: () => void;
  signedIn?: boolean;
}> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    {
      url: "http://localhost:3000/events/new",
      pretendToBeVisual: true,
    },
  );
  jsdomWindow = dom.window;
  // Step 6 (E P4): the preview renders SeatMap, whose effects call
  // window.matchMedia + ResizeObserver — neither exists in jsdom
  // 26. Test-only stubs, assigned before installJsdomGlobals so its
  // getter loop exposes them on globalThis. The preview's map
  // content itself is proven by the browser checks (screenshots),
  // not by this file.
  (dom.window as unknown as Record<string, unknown>).matchMedia = () => ({
    matches: false,
    media: "",
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  });
  (dom.window as unknown as Record<string, unknown>).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
  TemplatePicker = (await import("@/components/TemplatePicker")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

describe.skipIf(!HAS_JSDOM)("TemplatePicker apply in place", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetchMock: Mock<(url: string | URL) => Promise<Response>>;
  let onSelect: Mock<(snapshot: TemplateSnapshot, id: string) => void>;
  let onClear: Mock<() => void>;
  // Deferred resolver for the slow pre-select in the race test.
  let resolveSlow: ((res: Response) => void) | null = null;

  const THEME = {
    bg: "#FAF6EF",
    surface: "#FFFDF8",
    ink: "#3B2A1E",
    muted: "#6B543F",
    gold: "#C9A227",
    goldDeep: "#B08D3C",
    burgundy: "#6D1A2D",
  };
  // Step 6 (E P4): the preview renders the FULL snapshot (settings
  // list, questions, seat cap) — so the fixtures are full
  // schema-valid snapshots, not the two-field stubs the old
  // one-tap tests used (a partial snapshot would crash the
  // preview on customQuestions, exactly as a corrupt one should
  // be refused at read time).
  const SNAP1 = {
    hall: {
      venueId: "grand-hall",
      venueName: "The Grand Hall",
      isCustom: false,
      hallType: null,
      layout: [{ label: "T-01", kind: "round", x: 30, y: 30, vip: false, seats: 10 }],
      theme: THEME,
      features: null,
      photo: null,
    },
    mealOptions: ["Meat dish"],
    mealOptionsAr: ["طبق لحم"],
    linkMode: "private",
    generalOpen: false,
    seatCap: null,
    pickMode: "instant",
    autoApproveClean: false,
    inviteText: "",
    customQuestions: [],
    themeOverride: null,
    approvalExpectation: null,
    doorMode: "qr",
    eventType: "annual-dinner",
  } as unknown as TemplateSnapshot;
  const SNAP2 = {
    hall: null,
    mealOptions: [],
    mealOptionsAr: [],
    linkMode: "general",
    generalOpen: true,
    seatCap: null,
    pickMode: "instant",
    autoApproveClean: false,
    inviteText: "",
    customQuestions: [],
    themeOverride: null,
    approvalExpectation: null,
    doorMode: "name-list",
    eventType: "standing-reception",
  } as unknown as TemplateSnapshot;
  const SNAP9 = {
    hall: {
      venueId: "grand-hall",
      venueName: "The Grand Hall",
      isCustom: false,
      hallType: null,
      layout: [{ label: "T-01", kind: "round", x: 30, y: 30, vip: false, seats: 10 }],
      theme: THEME,
      features: null,
      photo: null,
    },
    mealOptions: ["Meat dish"],
    mealOptionsAr: ["طبق لحم"],
    linkMode: "private",
    generalOpen: false,
    seatCap: null,
    pickMode: "instant",
    autoApproveClean: false,
    inviteText: "",
    customQuestions: [],
    themeOverride: null,
    approvalExpectation: null,
    doorMode: "qr",
    eventType: "annual-dinner",
  } as unknown as TemplateSnapshot;

  const LIST = [
    {
      id: "t1",
      name: "First Template",
      sourceEventId: null,
      createdAt: "",
      updatedAt: "",
      venueName: "The Grand Hall",
      venueId: "grand-hall",
      tables: 10,
      seats: 120,
      meals: ["Meat dish"],
      linkMode: "private",
      pickMode: "instant",
      seatCap: null,
      doorMode: "qr",
      rulesCarried: 0,
      rulesNotCarried: 0,
    },
    {
      id: "t2",
      name: "Second Template",
      sourceEventId: null,
      createdAt: "",
      updatedAt: "",
      venueName: null,
      venueId: null,
      tables: 0,
      seats: 0,
      meals: [],
      linkMode: "general",
      pickMode: "instant",
      seatCap: null,
      doorMode: "name-list",
      rulesCarried: 0,
      rulesNotCarried: 0,
    },
  ];

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  // Step 5 (D3): one starter summary, as GET
  // /api/templates?builtins=1 returns it. The picker renders the
  // localized name + description from the dictionary for a builtin
  // id, so the summary's own name is only the fallback.
  const WEDDING_STARTER = {
    id: "builtin-wedding",
    name: "Wedding",
    sourceEventId: null,
    createdAt: "",
    updatedAt: "",
    venueName: null,
    venueId: null,
    tables: 0,
    seats: 0,
    meals: ["Meat dish", "Vegetarian dish"],
    linkMode: "general",
    pickMode: "instant",
    seatCap: null,
    doorMode: "name-list",
    rulesCarried: 0,
    rulesNotCarried: 0,
    builtinKey: "wedding",
  };

  beforeEach(() => {
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/events/new");
    onSelect = vi.fn();
    onClear = vi.fn();
    resolveSlow = null;
    fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === "/api/templates?builtins=1") {
        return jsonResponse({ templates: LIST, builtins: [] });
      }
      if (u.startsWith("/api/templates/t1")) {
        return jsonResponse({ template: { name: "First Template", snapshot: SNAP1 } });
      }
      if (u.startsWith("/api/templates/t2")) {
        return jsonResponse({ template: { name: "Second Template", snapshot: SNAP2 } });
      }
      if (u.startsWith("/api/templates/t9")) {
        return jsonResponse({ template: { name: "Secret Template", snapshot: SNAP9 } });
      }
      if (u.startsWith("/api/templates/builtin-wedding")) {
        return jsonResponse({ template: { name: "Wedding", snapshot: SNAP2 } });
      }
      return jsonResponse({}, false, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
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
    window.history.replaceState(null, "", "/events/new");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  async function renderPicker(props: {
    signedIn?: boolean;
    selectedId?: string | null;
  }): Promise<HTMLDivElement> {
    const Picker = TemplatePicker;
    const createRoot = createRootFn;
    if (!Picker || !createRoot) throw new Error("picker test ran without jsdom");
    if (!container) {
      container = document.createElement("div");
      document.body.appendChild(container);
      root = createRoot(container);
    }
    await act(async () => {
      root!.render(
        React.createElement(Picker, {
          onSelect,
          selectedId: props.selectedId ?? null,
          onClear,
          ...(props.signedIn !== undefined ? { signedIn: props.signedIn } : {}),
        }),
      );
    });
    await flushMicrotasks();
    return container;
  }

  function rowButton(el: HTMLElement, name: string): HTMLButtonElement {
    const btn = [...el.querySelectorAll("button")].find((b) =>
      (b.textContent ?? "").includes(name),
    );
    if (!btn) throw new Error(`no row button for ${name}`);
    return btn as HTMLButtonElement;
  }

  // Step 6 (E P4): the preview's second, explicit tap.
  function applyButton(el: HTMLElement): HTMLButtonElement {
    const btn = [...el.querySelectorAll("button")].find(
      (b) => (b.textContent ?? "").trim() === "Use this setup",
    );
    if (!btn) throw new Error("no preview apply button");
    return btn as HTMLButtonElement;
  }

  async function click(el: HTMLElement) {
    await act(async () => {
      el.click();
    });
    await flushMicrotasks();
  }

  it("signed-in row tap: opens the preview; 'Use this setup' applies, banner names the template, Clear undoes in place", async () => {
    const el = await renderPicker({ signedIn: true });
    await click(rowButton(el, "First Template"));
    // Step 6 (E P4): the first tap previews — it does NOT apply.
    expect(onSelect).not.toHaveBeenCalled();
    expect(el.textContent).toContain("What's inside");
    expect(el.textContent).toContain("Use this setup");
    // The second, explicit tap applies.
    await click(applyButton(el));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(SNAP1, "t1");
    // The parent sets selectedId after onSelect — the banner must
    // name the template, not the generic copy.
    await renderPicker({ signedIn: true, selectedId: "t1" });
    expect(el.textContent).toContain(
      "Template “First Template” applied — check the hall, then add your guests.",
    );
    expect(el.textContent).not.toContain("Template applied — check the hall");
    const clear = [...el.querySelectorAll("button")].find(
      (b) => (b.textContent ?? "").trim() === "Cancel",
    );
    expect(clear).toBeTruthy();
    await click(clear as HTMLButtonElement);
    expect(onClear).toHaveBeenCalledTimes(1);
    // Parent clears selectedId — the banner goes away with it.
    await renderPicker({ signedIn: true, selectedId: null });
    expect(el.textContent).not.toContain("Template “First Template” applied");
  });

  it("starter row tap: previews, then applies through the same fetch path, banner names the starter", async () => {
    // Step 5 (D3): the starter row is a normal picker row — the
    // preview opens on the first tap and "Use this setup" applies
    // it in place, and the banner names it in the current language
    // (dictionary), not the API's fallback name.
    fetchMock.mockImplementation(async (url: string | URL) => {
      const u = String(url);
      if (u === "/api/templates?builtins=1") {
        return jsonResponse({ templates: LIST, builtins: [WEDDING_STARTER] });
      }
      if (u.startsWith("/api/templates/builtin-wedding")) {
        return jsonResponse({ template: { name: "Wedding", snapshot: SNAP2 } });
      }
      if (u.startsWith("/api/templates/t1")) {
        return jsonResponse({ template: { name: "First Template", snapshot: SNAP1 } });
      }
      if (u.startsWith("/api/templates/t2")) {
        return jsonResponse({ template: { name: "Second Template", snapshot: SNAP2 } });
      }
      return jsonResponse({}, false, 404);
    });
    const el = await renderPicker({ signedIn: false });
    expect(el.textContent).toContain("Starter templates");
    await click(rowButton(el, "Wedding"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(el.textContent).toContain("What's inside");
    await click(applyButton(el));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(SNAP2, "builtin-wedding");
    await renderPicker({ signedIn: false, selectedId: "builtin-wedding" });
    expect(el.textContent).toContain(
      "Template “Wedding” applied — no hall to check. Add your guests.",
    );
  });

  it("hall-less row tap: previews (no hall section), then applies; banner uses the named no-hall copy", async () => {
    const el = await renderPicker({ signedIn: true });
    await click(rowButton(el, "Second Template"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(el.textContent).toContain("What's inside");
    await click(applyButton(el));
    expect(onSelect).toHaveBeenCalledWith(SNAP2, "t2");
    await renderPicker({ signedIn: true, selectedId: "t2" });
    expect(el.textContent).toContain(
      "Template “Second Template” applied — no hall to check. Add your guests.",
    );
  });

  it("?template= pre-select of a listed template names it in the banner", async () => {
    window.history.replaceState(null, "", "/events/new?template=t1");
    const el = await renderPicker({ signedIn: true });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(SNAP1, "t1");
    await renderPicker({ signedIn: true, selectedId: "t1" });
    expect(el.textContent).toContain("Template “First Template” applied");
  });

  it("?template= pre-select of a template NOT in the list still shows the banner", async () => {
    // Secret-link host: signedIn=false, fromEvent carries the host
    // secret — the template is not in any account list, so the old
    // code filled the form silently with no banner and no Clear.
    window.history.replaceState(null, "", "/events/new?template=t9&fromEvent=e1");
    const el = await renderPicker({ signedIn: false });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(SNAP9, "t9");
    await renderPicker({ signedIn: false, selectedId: "t9" });
    expect(el.textContent).toContain("Template “Secret Template” applied");
    expect(
      [...el.querySelectorAll("button")].some(
        (b) => (b.textContent ?? "").trim() === "Cancel",
      ),
    ).toBe(true);
  });

  it("anonymous ?template= 404 shows sign-in guidance, not the generic error", async () => {
    window.history.replaceState(null, "", "/events/new?template=gone");
    const el = await renderPicker({ signedIn: false });
    expect(onSelect).not.toHaveBeenCalled();
    expect(el.textContent).toContain(
      "Sign in to open this template — or open it from your event's host link.",
    );
    expect(el.textContent).not.toContain("Something went wrong. Please try again.");
  });

  it("anonymous box has a real sign-in action pointing at /home", async () => {
    const el = await renderPicker({ signedIn: false });
    // Market-readiness: sign-in preserves intent via ?next=…#signin
    // (safeNextPath-validated), so the href is /home?next=… not bare /home.
    const link = el.querySelector('a[href^="/home?next="]');
    expect(link).not.toBeNull();
    expect(link?.textContent).toContain("Sign in");
  });

  it("while a pre-select is in flight the rows are disabled, so a tap cannot land mid-fetch", async () => {
    // First line of defence for the last-write-wins race: a slow
    // pre-select resolving after a tap must not clobber the tap —
    // and a tap cannot even start while the pre-select is in flight,
    // because the rows are disabled={loadingOne}. The sequence guard
    // (createSelectSeq, unit-tested in
    // tests/template-apply-in-place.test.ts) is the backstop for a
    // tap that gets through anyway; this test proves the UI guard
    // that makes the race unreachable in the first place.
    window.history.replaceState(null, "", "/events/new?template=t1");
    fetchMock.mockImplementation(async (url: string | URL) => {
      const u = String(url);
      if (u === "/api/templates?builtins=1") return jsonResponse({ templates: LIST, builtins: [] });
      if (u.startsWith("/api/templates/t1")) {
        return new Promise<Response>((resolve) => {
          resolveSlow = resolve;
        });
      }
      return jsonResponse({}, false, 404);
    });
    const el = await renderPicker({ signedIn: true });
    await flushMicrotasks();
    expect(onSelect).not.toHaveBeenCalled();
    const rows = [...el.querySelectorAll("button")].filter((b) =>
      (b.textContent ?? "").includes("Template"),
    );
    expect(rows.length).toBe(2);
    expect(rows.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    // Let the pre-select resolve — it applies exactly once, and the
    // rows enable again.
    await act(async () => {
      resolveSlow?.(jsonResponse({ template: { name: "First Template", snapshot: SNAP1 } }));
    });
    await flushMicrotasks();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(SNAP1, "t1");
    expect(
      [...el.querySelectorAll("button")]
        .filter((b) => (b.textContent ?? "").includes("Template"))
        .every((b) => !(b as HTMLButtonElement).disabled),
    ).toBe(true);
  });
});
