/**
 * Market-readiness fix round — D2 type-then-erase, editor-state proof.
 *
 * The first build's D2 fix was PROVEN BROKEN by the independent
 * verifier (VERIFY.md defect 1): the editor's `set()` only ever set
 * `mealsDefault: true`, so typing a meal and erasing it again left
 * the sticky flag true and Save wrote `'[]'` (explicit no-meals)
 * over a NULL (no-default) profile. The first build's checks could
 * not catch it: its unit test drove the stateless pure function
 * only, and its browser regex matched the Clear button's own text
 * ("No default — ask me each time").
 *
 * These tests drive the REAL ProfileEditor in jsdom (same in-file
 * jsdom install as tests/home-signin-reset.test.ts; jsdom is a
 * devDependency) and prove the outcome the verifier proved by hand:
 * type a meal char by char, erase it char by char, Save — then read
 * the profile back from the database. The decisive assertion is the
 * direct DB read (`getOrganizerProfile`), not page text: the save
 * body the editor PUTs is replayed through the real PUT route with
 * a real session, and the stored `defaultMealOptions` must be NULL.
 *
 * Counter-cases in the same file: a real meal still saves as a
 * list, removing the last row still saves explicit `[]`, and the
 * "No default" control still clears back to NULL.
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
import { NextRequest } from "next/server";
import React, { act, type ComponentType } from "react";
import type { Root } from "react-dom/client";
import { useTempDb } from "./setup";
import { createAccount, createSession } from "@/lib/host-accounts";
import {
  getOrganizerProfile,
  upsertOrganizerProfile,
  type OrganizerProfile,
} from "@/lib/organizer-profiles";
import { PUT as putProfileRoute } from "@/app/api/organizer/profile/route";

// The editor reads useRouter (next/navigation) — mock it before any
// import touches it; the save flow only calls router.refresh().
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/home/profile",
  useSearchParams: () => new URLSearchParams(),
}));

// S-16: the editor renders bare (no <LanguageProvider>); useLang
// falls back to the REGISTERED English dict, and this side-effect
// import is what registers it.
import "@/lib/i18n";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

await useTempDb();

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
}

let jsdomWindow: JsdomWindow | null = null;
let ProfileEditor: ComponentType<{
  initial: OrganizerProfile | null;
  venues: [];
  onDirtyChange?: (dirty: boolean) => void;
}> | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/home/profile", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
  ProfileEditor = (await import("@/app/home/profile/ProfileEditor")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

const PASSWORD = "correct-horse-battery-staple";
const PROFILE_URL = "http://localhost/api/organizer/profile";

describe.skipIf(!HAS_JSDOM)("ProfileEditor D2 — type-then-erase (fix round)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetchMock: Mock;
  let savedBody: Record<string, unknown> | null;

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    savedBody = null;
    fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (typeof init?.body === "string") {
        savedBody = JSON.parse(init.body) as Record<string, unknown>;
      }
      return jsonResponse({});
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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function flushMicrotasks(times = 25) {
    await act(async () => {
      for (let i = 0; i < times; i++) await Promise.resolve();
    });
  }

  async function renderEditor(): Promise<HTMLDivElement> {
    const Editor = ProfileEditor;
    const createRoot = createRootFn;
    if (!Editor || !createRoot) throw new Error("editor test ran without jsdom");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(
        React.createElement(Editor, { initial: null, venues: [] }),
      );
    });
    await flushMicrotasks();
    return container;
  }

  /** Native-setter + jsdom input event, as in home-signin-reset. */
  function setInput(el: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(el, value);
    const DomEvent = (jsdomWindow as unknown as typeof window).Event;
    el.dispatchEvent(new DomEvent("input", { bubbles: true }));
  }

  /** Type then erase char by char, exactly the verifier's probe. */
  async function typeThenErase(input: HTMLInputElement, text: string) {
    for (let i = 1; i <= text.length; i++) {
      await act(async () => {
        setInput(input, text.slice(0, i));
      });
    }
    await flushMicrotasks();
    for (let i = text.length - 1; i >= 0; i--) {
      await act(async () => {
        setInput(input, text.slice(0, i));
      });
    }
    await flushMicrotasks();
  }

  function mealEnInput(): HTMLInputElement {
    const el = container!.querySelector(
      "#profile-meal-en-0",
    ) as HTMLInputElement | null;
    expect(el, "the editor shows one blank meal row").not.toBeNull();
    return el!;
  }

  function clearButton(): HTMLButtonElement | undefined {
    return [...container!.querySelectorAll("button")].find(
      (b) => b.textContent === "No default — ask me each time",
    ) as HTMLButtonElement | undefined;
  }

  async function clickSave() {
    const save = [...container!.querySelectorAll("button")].find(
      (b) => b.textContent === "Save profile",
    );
    expect(save, "a Save profile button exists").toBeDefined();
    await act(async () => {
      save!.click();
    });
    await flushMicrotasks();
  }

  /** Replay the editor's PUT body through the real route, then read the DB. */
  async function saveBodyToDb(
    email: string,
  ): Promise<ReturnType<typeof getOrganizerProfile>> {
    expect(savedBody, "the editor PUT a profile body").not.toBeNull();
    const { account } = await createAccount(email, PASSWORD);
    const { token, csrfToken } = await createSession(account.id, "D2 device");
    const res = await putProfileRoute(
      new NextRequest(new URL(PROFILE_URL), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: `si_session=${token}; si_csrf=${csrfToken}`,
          "x-csrf-token": csrfToken,
          "x-forwarded-for": "203.0.113.77",
        },
        body: JSON.stringify(savedBody),
      }),
    );
    expect(res.status, "the replayed PUT succeeds").toBe(201);
    return getOrganizerProfile(account.id);
  }

  it("type-then-erase + Save writes NULL, not '[]' — direct DB read", async () => {
    const el = await renderEditor();
    const input = mealEnInput();
    expect(input.value).toBe("");
    // No default yet: the hint shows, the Clear control does not.
    expect(el.textContent).toContain(
      "No default set — new events ask you about meals.",
    );
    expect(clearButton()).toBeUndefined();

    await typeThenErase(input, "Meat dish");
    // After the erase the rows are blank again: the editor must be
    // back in the no-default state — the hint, not the Clear control.
    // (Exact text, not a regex: the Clear button's own label contains
    // "No default", which is what fooled the first build's check.)
    expect(el.textContent).toContain(
      "No default set — new events ask you about meals.",
    );
    expect(clearButton()).toBeUndefined();

    await clickSave();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(savedBody!.defaultMealOptions).toBeNull();
    expect(savedBody!.defaultMealOptionsAr).toBeNull();
    const stored = await saveBodyToDb(`d2-erase-${Date.now()}@example.com`);
    expect(stored?.defaultMealOptions).toBeNull();
    expect(stored?.defaultMealOptionsAr).toBeNull();
  });

  it("typing a real meal asserts the default and Save stores the list", async () => {
    await renderEditor();
    const input = mealEnInput();
    await act(async () => {
      setInput(input, "Meat dish");
    });
    await flushMicrotasks();
    // A real meal IS a choice: the Clear control appears.
    expect(clearButton()).toBeDefined();
    await clickSave();
    expect(savedBody!.defaultMealOptions).toEqual(["Meat dish"]);
    const stored = await saveBodyToDb(`d2-real-${Date.now()}@example.com`);
    expect(stored?.defaultMealOptions).toEqual(["Meat dish"]);
  });

  it("removing the last row asserts explicit no-meals and Save stores []", async () => {
    await renderEditor();
    const remove = [...container!.querySelectorAll("button")].find(
      (b) => b.getAttribute("aria-label") === "Remove 1",
    );
    expect(remove, "the last row can be removed").toBeDefined();
    await act(async () => {
      remove!.click();
    });
    await flushMicrotasks();
    expect(clearButton()).toBeDefined();
    await clickSave();
    expect(savedBody!.defaultMealOptions).toEqual([]);
    const stored = await saveBodyToDb(`d2-empty-${Date.now()}@example.com`);
    expect(stored?.defaultMealOptions).toEqual([]);
    expect(stored?.defaultMealOptionsAr).toEqual([]);
  });

  it("the 'No default' control clears a real default back to NULL", async () => {
    // A profile WITH a default loads with the Clear control; clicking
    // it and saving must write NULL. (The editor loads its initial
    // profile from the `initial` prop, so seed one first.)
    const { account } = await createAccount(
      `d2-clear-${Date.now()}@example.com`,
      PASSWORD,
    );
    await upsertOrganizerProfile(account.id, {
      displayName: "Org",
      defaultMealOptions: ["Fish dish"],
      defaultMealOptionsAr: ["طبق سمك"],
    });
    const profile = await getOrganizerProfile(account.id);
    expect(profile?.defaultMealOptions).toEqual(["Fish dish"]);
    // Re-render with the seeded profile as initial.
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRootFn!(container);
    await act(async () => {
      root!.render(
        React.createElement(ProfileEditor!, { initial: profile, venues: [] }),
      );
    });
    await flushMicrotasks();
    expect(clearButton()).toBeDefined();
    await act(async () => {
      clearButton()!.click();
    });
    await flushMicrotasks();
    expect(clearButton()).toBeUndefined();
    await clickSave();
    expect(savedBody!.defaultMealOptions).toBeNull();
  });
});
