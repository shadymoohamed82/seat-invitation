/**
 * Step 9 polish (items 1 + 2) — the Step 1 round card + the creation
 * summary line, rendered in jsdom.
 *
 * ITEM 1 (O-2 round-card quirk, pre-existing): a round-layout hall
 * without a hall type (garden-terrace) made the "Round tables" card
 * ring as if it were selected — the ring keyed on the SHAPE
 * (`shape === "round"`), not on the hall actually picked — and
 * tapping the apparently-selected card switched the hall to
 * grand-hall (pickVenue(roundDefault)). The card must ring only
 * when the picked hall IS the round default, and tapping it when
 * already on that hall must not re-pick anything.
 *
 * ITEM 2 (O-3): the live summary under the type grid said "1 meals"
 * / "1 وجبات". One meal reads "1 meal" / "وجبة واحدة" (the
 * formatNeedsCount pattern from Step 3's "1 guests" fix). The same
 * "1 guests" miss sat on the venue-card capacity line
 * (`{capacity} {dict.guests}`) — fixed in the same round, only at
 * count 1, so every other count renders byte-identical.
 *
 * Harness: the door-camera pattern (jsdom installed in-file, no DOM
 * test setup in the repo) + ResizeObserver/matchMedia stubs — SeatMap
 * measures its width and honours prefers-reduced-motion in effects,
 * and jsdom provides neither.
 */
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import React, { act, type ComponentType } from "react";
import type { Root } from "react-dom/client";

import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { DEFAULT_VENUES } from "@/features/seating";
import type { NewEventFormState } from "@/components/new-event/useNewEventForm";

// LanguageProvider calls useRouter (m7 pattern — mock it; the
// provider only needs push/refresh for the language switch).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/events/new",
  useSearchParams: () => new URLSearchParams(),
}));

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
    // Keep Node's navigator; the mock is defined on it in beforeEach.
  }
}

let jsdomWindow: JsdomWindow | null = null;
let StepShape: ComponentType<{
  form: NewEventFormState;
  layouts: Record<string, never[]>;
}> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/events/new", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  // SeatMap effects need both: jsdom has neither. `window` here is
  // globalThis (installJsdomGlobals sets g.window = g), so the
  // stubs live on globalThis, not on the jsdom window object.
  (globalThis as Record<string, unknown>).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (globalThis as Record<string, unknown>).matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  createRootFn = (await import("react-dom/client")).createRoot;
  StepShape = (await import("@/components/new-event/StepShape")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

const GRAND_HALL = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
const GARDEN_TERRACE = DEFAULT_VENUES.find((v) => v.id === "garden-terrace")!;

function makeForm(overrides: Record<string, unknown> = {}) {
  const pickVenue = vi.fn();
  const pickHall = vi.fn();
  const setStep = vi.fn();
  const discardCustom = vi.fn();
  const form = {
    dict: dicts.en,
    lang: "en",
    roundDefault: GRAND_HALL,
    hallTypeVenues: [],
    shape: "round",
    customActive: false,
    venueId: "grand-hall",
    previewTheme: (t: unknown) => t,
    discardCustom,
    pickVenue,
    pickHall,
    startCustom: vi.fn(),
    setStep,
    eventType: "annual-dinner",
    pickEventType: vi.fn(),
    noHall: false,
    pickNoHall: vi.fn(),
    meals: [
      { en: "Meat dish", ar: "طبق لحم" },
      { en: "Vegetarian dish", ar: "طبق نباتي" },
    ],
    linkMode: "private",
    doorMode: "qr",
    ...overrides,
  };
  return { form: form as unknown as NewEventFormState, pickVenue, pickHall, setStep, discardCustom };
}

function renderStepShape(form: NewEventFormState, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRootFn!(container);
  act(() => {
    root.render(
      React.createElement(
        LanguageProvider,
        { initialLang: lang, initialDict: dicts[lang], children: React.createElement(StepShape!, { form, layouts: {} }) },
      ),
    );
  });
  return { container, root };
}

// R2-2: the card carries the hall name, not the shape name.
// Recovery2 axe: no aria-label shorter than the visible text —
// the accessible name is the visible text; find by identity id.
function roundCard(container: Element): HTMLButtonElement {
  const btn = container.querySelector(
    'button[data-hall-identity="grand-hall"]',
  );
  if (!btn) throw new Error("round card not found");
  expect(btn.textContent).toContain("The Grand Hall");
  expect(btn.getAttribute("aria-label")).toBeNull();
  return btn as HTMLButtonElement;
}

describe.skipIf(!HAS_JSDOM)("Step 9 item 1 — the round card rings the picked hall", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("a garden-terrace pick does NOT ring the round card (same shape, different hall)", () => {
    const { form } = makeForm({ venueId: GARDEN_TERRACE.id, shape: "round" });
    const { container, root } = renderStepShape(form);
    try {
      const btn = roundCard(container);
      // Unselected: no gold ring (boxShadow is the ring) and the
      // border is the faint gold, not the solid gold.
      expect(btn.style.boxShadow).toBe("");
      expect(btn.style.borderColor).not.toBe("rgb(201, 162, 39)");
    } finally {
      act(() => root.unmount());
    }
  });

  it("a grand-hall pick DOES ring the round card", () => {
    const { form } = makeForm({ venueId: "grand-hall", shape: "round" });
    const { container, root } = renderStepShape(form);
    try {
      expect(roundCard(container).style.boxShadow).not.toBe("");
    } finally {
      act(() => root.unmount());
    }
  });

  it("tapping the round card while on grand-hall re-picks nothing (advances only)", () => {
    const { form, pickVenue, setStep } = makeForm({ venueId: "grand-hall" });
    const { container, root } = renderStepShape(form);
    try {
      act(() => {
        roundCard(container).dispatchEvent(
          new MouseEvent("click", { bubbles: true }),
        );
      });
      expect(pickVenue).not.toHaveBeenCalled();
      expect(setStep).toHaveBeenCalledWith(2);
    } finally {
      act(() => root.unmount());
    }
  });

  it("tapping the round card from garden-terrace picks grand-hall (the card IS that hall)", () => {
    const { form, pickVenue, setStep } = makeForm({
      venueId: GARDEN_TERRACE.id,
      shape: "round",
    });
    const { container, root } = renderStepShape(form);
    try {
      act(() => {
        roundCard(container).dispatchEvent(
          new MouseEvent("click", { bubbles: true }),
        );
      });
      expect(pickVenue).toHaveBeenCalledWith(GRAND_HALL);
      expect(setStep).toHaveBeenCalledWith(2);
    } finally {
      act(() => root.unmount());
    }
  });
});

describe.skipIf(!HAS_JSDOM)("Step 9 item 2 — singulars in the creation summary", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("1 meal reads '1 meal', never '1 meals'", () => {
    const { form } = makeForm({ meals: [{ en: "Meat dish", ar: "طبق لحم" }] });
    const { container, root } = renderStepShape(form);
    try {
      expect(container.textContent).toContain("1 meal");
      expect(container.textContent).not.toContain("1 meals");
    } finally {
      act(() => root.unmount());
    }
  });

  it("1 meal reads 'وجبة واحدة' in Arabic, never '1 وجبات'", () => {
    const { form } = makeForm({
      dict: dicts.ar,
      lang: "ar",
      meals: [{ en: "Meat dish", ar: "طبق لحم" }],
    });
    const { container, root } = renderStepShape(form, "ar");
    try {
      expect(container.textContent).toContain("وجبة واحدة");
      expect(container.textContent).not.toContain("1 وجبات");
    } finally {
      act(() => root.unmount());
    }
  });

  it("2 meals and 0 meals are unchanged", () => {
    const two = makeForm();
    const { container: c2, root: r2 } = renderStepShape(two.form);
    try {
      expect(c2.textContent).toContain("2 meals");
    } finally {
      act(() => r2.unmount());
    }
    const none = makeForm({ meals: [] });
    const { container: c0, root: r0 } = renderStepShape(none.form);
    try {
      expect(c0.textContent).toContain(dicts.en.eventTypeSummaryNoMeals);
    } finally {
      act(() => r0.unmount());
    }
  });

  // NOTE (item 2 scope): the venue-card capacity line
  // (`{capacity} {dict.guests}` — StepShape:163, StepShape:217,
  // StepLook:190) has the same "1 Guests" miss at capacity 1, but it
  // is NOT the summary line, so it is not fixed here — it is listed
  // by name in the Step 9 report as named future work. No built-in
  // hall has capacity 1; only a 1-seat custom hall hits it.
});
