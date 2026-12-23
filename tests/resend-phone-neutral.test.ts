/**
 * Lane F — resend-by-phone companions tell the truth.
 * The route (Lane D) answers the phone path with a neutral
 * 200 { requestReceived: true } — match and no-match identical,
 * never invitePath/guestName — while name + entry code still
 * returns { invitePath, guestName }. Proves: ResendLink renders
 * the phone-neutral "request received / host resends" state (no
 * origin+undefined, no link), the code flow still shows the
 * link, a 429 reads as rate-limited (not "no match"), and the
 * EN/AR phone copy no longer promises the link appears here.
 * Cannot prove: live look on a real phone.
 */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import fs from "node:fs";
import path from "node:path";
import type { Root } from "react-dom/client";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import ResendLink from "@/components/ResendLink";
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

// ---------------------------------------------------------------- jsdom
// Same in-file jsdom pattern as tests/loading-phase2.test.ts.
type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (html?: string, options?: Record<string, unknown>) => { window: JsdomWindow };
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
    if (key === "window" || key === "self" || key === "top" || key === "parent") continue;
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
if (jsdomMod) {
  const dom = new jsdomMod.JSDOM(
    "<!DOCTYPE html><html><head></head><body></body></html>",
    { url: "http://localhost:3000/", pretendToBeVisual: true },
  );
  jsdomWindow = dom.window;
  installJsdomGlobals(dom.window);
}
afterAll(() => jsdomWindow?.close());

describe("Lane F dict copy — phone never promises the link on screen", () => {
  it("recoverPhoneWhy EN+AR: host resends, link does not appear here", () => {
    expect(en.recoverPhoneWhy).not.toContain("link appears here");
    expect(en.recoverPhoneWhy).toContain("host will see your request");
    expect(en.recoverPhoneWhy).toContain("won't appear here");
    expect(ar.recoverPhoneWhy).not.toContain("رابط دعوتك هيظهر هنا");
    expect(ar.recoverPhoneWhy).toContain("هيشوف طلبك");
    expect(ar.recoverPhoneWhy).toContain("مش هيظهر هنا");
  });
  it("code copy still promises on-screen link (true for entry code)", () => {
    expect(en.recoverCodeWhy).toContain("appears here");
    expect(ar.recoverCodeWhy).toContain("هيظهر هنا");
  });
  it("phone-neutral success keys exist in both dicts, language-pure", () => {
    const e = en as unknown as Record<string, string>;
    const a = ar as unknown as Record<string, string>;
    for (const k of ["recoverPhoneRequestTitle", "recoverPhoneRequestWhy", "recoverPhoneSending"]) {
      expect(e[k], k).toBeTruthy();
      expect(a[k], k).toBeTruthy();
      expect(e[k], k).not.toMatch(/[؀-ۿ]/);
      expect(a[k], k).not.toMatch(/[A-Za-z]/);
    }
    // Neutral: conditional on a match, never "we found you".
    expect(e.recoverPhoneRequestWhy).toContain("If your name and phone number match");
    expect(e.recoverPhoneRequestWhy).toContain("Nothing is sent automatically");
  });
  it("component handles requestReceived and guards invitePath", () => {
    const src = read("src/components/ResendLink.tsx");
    expect(src).toContain("requestReceived");
    // invitePath is only concatenated behind a type+shape guard,
    // so a phone answer can never become "origin+undefined".
    expect(src).toContain('typeof data.invitePath === "string"');
    expect(src).toContain("recoverPhoneRequestTitle");
  });
  it("openapi resend shape documents both answers truthfully", () => {
    const src = read("scripts/openapi/paths-guest-halls.ts");
    const at = src.indexOf('"/api/invite/resend"');
    const block = src.slice(at, at + 900);
    expect(block).toContain("requestReceived");
    expect(block).toContain("invitePath: str().optional()");
    expect(block).toMatch(/phone/i);
    expect(block).toContain("never");
  });
});

describe.skipIf(!HAS_JSDOM)("Lane F ResendLink behaviour (jsdom)", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = null;
    container?.remove();
    container = null;
    vi.unstubAllGlobals();
  });

  async function mount(lang: "en" | "ar", el: React.ReactElement) {
    container = document.createElement("div");
    document.body.appendChild(container);
    const { createRoot } = await import("react-dom/client");
    root = createRoot(container);
    await act(async () => {
      root!.render(
        React.createElement(LanguageProvider, {
          initialLang: lang,
          initialDict: getDict(lang),
          children: el,
        }),
      );
    });
    return container;
  }

  function setInputValue(el: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(el, value);
    el.dispatchEvent(
      new (jsdomWindow as unknown as { Event: typeof Event }).Event("input", {
        bubbles: true,
      }),
    );
  }

  function stubFetch(status: number, body: unknown) {
    const fn = vi.fn(async () => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }));
    vi.stubGlobal("fetch", fn);
    return fn;
  }

  async function fillAndSubmit(c: HTMLElement, second: string, buttonText: string) {
    const inputs = [...c.querySelectorAll("input")];
    expect(inputs.length).toBe(2);
    await act(async () => {
      setInputValue(inputs[0], "Aya Samy");
      setInputValue(inputs[1], second);
    });
    const button = [...c.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(buttonText),
    )!;
    expect(button, buttonText).toBeTruthy();
    expect(button.disabled).toBe(false);
    await act(async () => {
      button.click();
    });
    // Let the fetch promise chain settle into state.
    await act(async () => {});
  }

  it("phone submit → neutral request-received state, no link, no undefined (EN)", async () => {
    const fetchFn = stubFetch(200, { requestReceived: true });
    const c = await mount(
      "en",
      React.createElement(ResendLink, { eventId: "evt-1", initialPath: "phone" }),
    );
    expect(c.textContent).toContain("won't appear here");
    await fillAndSubmit(c, "01001234567", "Ask the host to resend it");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(c.textContent).toContain("Request received");
    expect(c.textContent).toContain("they'll see your request and can resend your link");
    expect(c.textContent).not.toContain("undefined");
    expect(c.textContent).not.toContain("Your invitation link");
    expect(c.querySelector('a[href*="/invite/"]')).toBeNull();
  });

  it("phone submit → neutral state in Arabic, no undefined", async () => {
    stubFetch(200, { requestReceived: true });
    const c = await mount(
      "ar",
      React.createElement(ResendLink, { eventId: "evt-1", initialPath: "phone" }),
    );
    expect(c.textContent).toContain("مش هيظهر هنا");
    await fillAndSubmit(c, "01001234567", "اسأل المضيف يبعته تاني");
    expect(c.textContent).toContain("وصل طلبك");
    expect(c.textContent).not.toContain("undefined");
    expect(c.querySelector('a[href*="/invite/"]')).toBeNull();
  });

  it("entry-code submit → link still shown on screen (unchanged)", async () => {
    stubFetch(200, { invitePath: "/invite/tok-123", guestName: "Aya Samy" });
    const c = await mount("en", React.createElement(ResendLink, { initialPath: "code" }));
    await fillAndSubmit(c, "ML-ABC-12", "Find my invitation");
    expect(c.textContent).toContain("Your invitation link");
    expect(c.textContent).toContain("http://localhost:3000/invite/tok-123");
    expect(c.textContent).not.toContain("Request received");
  });

  it("phone 429 → rate-limited honesty, never 'no invitation matches'", async () => {
    stubFetch(429, { error: "Too many requests", code: "RATE_LIMITED" });
    const c = await mount(
      "en",
      React.createElement(ResendLink, { eventId: "evt-1", initialPath: "phone" }),
    );
    await fillAndSubmit(c, "01001234567", "Ask the host to resend it");
    expect(c.textContent).toContain("Too many tries");
    expect(c.textContent).not.toContain("No invitation matches");
    expect(c.textContent).not.toContain("Request received");
  });

  it("code 404 → no-match honesty kept", async () => {
    stubFetch(404, {
      error:
        "No invitation matches those details — check the name and entry code, or ask the host for your link.",
    });
    const c = await mount("en", React.createElement(ResendLink, { initialPath: "code" }));
    await fillAndSubmit(c, "ML-XXX-99", "Find my invitation");
    expect(c.textContent).toContain("No invitation matches");
    expect(c.textContent).not.toContain("undefined");
  });
});
