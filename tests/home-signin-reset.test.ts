/**
 * Integration round, Step 4 — the /home sign-in form's reset mode.
 *
 * Proves in jsdom (same in-file install as tests/checkin-camera.test.ts;
 * jsdom is installed --no-save on this machine only, so without it
 * every test here SKIPS instead of failing the suite):
 * - "Forgot your password?" opens the reset mode: email + reset code
 *   + new password fields, a disabled Reset button with its why-line
 *   until all three are filled (the v2.23 F7 rule);
 * - a filled reset calls POST /api/auth/reset with exactly
 *   { email, resetCode, newPassword }, and on success shows
 *   "Password changed — sign in with your new password." and
 *   returns to the sign-in mode;
 * - a wrong code (403 WRONG_RESET_CODE) shows the refusal
 *   ("That reset code is wrong.") instead of the generic error —
 *   the route-level refusal itself is proved in auth-matrix.test.ts.
 *
 * What this cannot prove: the real reset against a live account
 * (the route + resetPasswordWithCode are proved in auth-matrix /
 * host-accounts tests); the browser pass covers the mode by hand.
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

// The form reads useRouter (next/navigation) — mock it before any
// import touches it; the reset flow never navigates, it only flips
// mode, so a stub router is enough.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/home",
  useSearchParams: () => new URLSearchParams(),
}));

// S-16: the form renders bare (no <LanguageProvider>); useLang falls
// back to the REGISTERED English dict, and this side-effect import
// is what registers it.
import "@/lib/i18n";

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
    Object.defineProperty(g.document as Document, "defaultView", {
      get: () => g,
      configurable: true,
    });
  } catch {
    // jsdom's defaultView already works — non-fatal either way.
  }
}

let jsdomWindow: JsdomWindow | null = null;
let HomeSignInForm: ComponentType | null = null;
let createRootFn: ((container: Element) => Root) | null = null;

if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/home", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
  createRootFn = (await import("react-dom/client")).createRoot;
  HomeSignInForm = (await import("@/app/home/HomeSignInForm")).default;
}

afterAll(() => {
  jsdomWindow?.close();
});

describe.skipIf(!HAS_JSDOM)("HomeSignInForm reset mode (Step 4)", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetchMock: Mock;

  function jsonResponse(body: unknown, ok = true, status = 200): Response {
    return { ok, status, json: async () => body } as unknown as Response;
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    fetchMock = vi.fn(async () => jsonResponse({ reset: true }));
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

  async function renderForm(): Promise<HTMLDivElement> {
    const Form = HomeSignInForm;
    const createRoot = createRootFn;
    if (!Form || !createRoot) throw new Error("reset test ran without jsdom");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(React.createElement(Form));
    });
    await flushMicrotasks();
    return container;
  }

  function findButton(label: string): HTMLButtonElement | undefined {
    if (!container) return undefined;
    return [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(label),
    );
  }

  function setInput(el: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(el, value);
    // The Event must come from jsdom's own window: the global
    // `window` here is Node's (its Event is rejected by jsdom
    // elements), and jsdom's Event is what dispatchEvent accepts.
    const DomEvent = (jsdomWindow as unknown as typeof window).Event;
    el.dispatchEvent(new DomEvent("input", { bubbles: true }));
  }

  async function openResetMode(): Promise<HTMLDivElement> {
    const el = await renderForm();
    const forgot = findButton("Forgot your password?");
    expect(forgot, "the sign-in form offers a forgot-password path").toBeDefined();
    await act(async () => {
      forgot!.click();
    });
    await flushMicrotasks();
    return el;
  }

  it("opens the reset mode with three fields and a disabled Reset button", async () => {
    const el = await openResetMode();
    expect(el.querySelector("h2")?.textContent).toBe("Reset password");
    const inputs = [...el.querySelectorAll("input")];
    expect(inputs.map((i) => i.type)).toEqual(["email", "text", "password"]);
    const reset = findButton("Reset password");
    expect(reset).toBeDefined();
    expect(reset!.disabled).toBe(true);
    // F7: the disabled button says why, next to itself.
    expect(el.textContent).toContain(
      "Enter your email, reset code, and a new password of at least 12 characters to continue.",
    );
    // The code bridge is named — no email reset is promised.
    expect(el.textContent).toContain("There is no email reset.");
  });

  it("a filled reset posts exactly { email, resetCode, newPassword } and returns to sign-in", async () => {
    const el = await openResetMode();
    const inputs = [...el.querySelectorAll("input")];
    await act(async () => {
      setInput(inputs[0]!, "host@example.com");
      setInput(inputs[1]!, "ABCD-1234-EFGH");
      setInput(inputs[2]!, "new-password-123");
    });
    await flushMicrotasks();
    const reset = findButton("Reset password");
    expect(reset!.disabled).toBe(false);
    await act(async () => {
      reset!.click();
    });
    await flushMicrotasks();
    // ci318-b: flag off (the default here), SocialSignInButtons
    // never probes /api/auth/better/status at all — the reset post
    // is the only fetch, exactly one, with exact body.
    expect(fetchMock.mock.calls).toHaveLength(1);
    const resetCalls = fetchMock.mock.calls.filter(
      (c) => (c as [string, RequestInit])[0] === "/api/auth/reset",
    );
    expect(resetCalls).toHaveLength(1);
    const [url, init] = resetCalls[0] as [string, RequestInit];
    expect(url).toBe("/api/auth/reset");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      email: "host@example.com",
      resetCode: "ABCD-1234-EFGH",
      newPassword: "new-password-123",
    });
    expect(el.textContent).toContain(
      "Password changed — sign in with your new password.",
    );
    // Details Wave 1 (Slice 4): heading deduped — the button
    // keeps "Sign in", the heading greets.
    expect(el.querySelector("h2")?.textContent).toBe("Welcome back");
  });

  it("a wrong code shows the refusal, not the generic error", async () => {
    fetchMock = vi.fn(async () =>
      jsonResponse({ error: "That reset code is wrong.", code: "WRONG_RESET_CODE" }, false, 403),
    );
    vi.stubGlobal("fetch", fetchMock);
    const el = await openResetMode();
    const inputs = [...el.querySelectorAll("input")];
    await act(async () => {
      setInput(inputs[0]!, "host@example.com");
      setInput(inputs[1]!, "WRONG-CODE-1234");
      setInput(inputs[2]!, "new-password-123");
    });
    await flushMicrotasks();
    await act(async () => {
      findButton("Reset password")!.click();
    });
    await flushMicrotasks();
    expect(el.textContent).toContain("That reset code is wrong.");
    // Still in reset mode — the host can retype the code.
    expect(el.querySelector("h2")?.textContent).toBe("Reset password");
  });

  it("sign-in mode is untouched: no reset fields, no forgot link in create mode", async () => {
    const el = await renderForm();
    // Details Wave 1 (Slice 4): heading deduped — the button
    // keeps "Sign in", the heading greets.
    expect(el.querySelector("h2")?.textContent).toBe("Welcome back");
    expect([...el.querySelectorAll("input")].map((i) => i.type)).toEqual([
      "email",
      "password",
    ]);
    const create = findButton("No account yet?");
    await act(async () => {
      create!.click();
    });
    await flushMicrotasks();
    expect(el.querySelector("h2")?.textContent).toBe("Create account");
    expect(findButton("Forgot your password?")).toBeUndefined();
  });
});
