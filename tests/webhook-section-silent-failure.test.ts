/**
 * WebhookSection silent / false-success honesty.
 *
 * The signing secret is shown exactly once, so a copy that did not
 * happen must never read as done — and must say so where the
 * organizer is looking, without telling them to reload (a reload
 * loses the secret for good). Siblings in the same file:
 *  - clipboard missing entirely (insecure context / old browser):
 *    `navigator.clipboard?.writeText(...).then(...)` threw uncaught
 *    and showed nothing;
 *  - a create/rotate that succeeds without a secret in the payload
 *    (or an `act` that rejects): the endpoint changed server-side,
 *    the shown-once secret never appeared, and nothing said so;
 *  - a chosen endpoint that has since been switched off staying
 *    "chosen", so the rule form would submit a dead endpoint.
 *
 * jsdom render pattern as tests/organizer-silent-load-siblings.test.ts.
 * Load/empty/busy honesty lives in the parent (IntegrationsClient
 * gates on data/error; useAutomationOverview alerts and finally-
 * clears busy) — this file pins only what WebhookSection owns.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { readFileSync } from "node:fs";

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
  url: "http://localhost:3107/settings/integrations",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const WebhookSection = (
  await import("@/app/settings/integrations/WebhookSection")
).default;

const SECRET = "test-secret-value";
const endpoint = (id: string, enabled = true) => ({
  id, url: `https://example.com/${id}`, enabled,
  secretVersion: 1, createdAt: "2026-12-23T00:00:00.000Z",
});

function props(
  actFn: (key: string, body: unknown, done?: string) => Promise<unknown>,
  lang: "en" | "ar" = "en",
  endpoints = [endpoint("e1"), endpoint("e2")],
) {
  return {
    dict: getDict(lang), lang,
    webhooks: {
      configured: true, endpoints, deliveries: [], deadLetters: 0,
    },
    triggers: ["guest.rsvp_confirmed"],
    triggerLabel: (t: string) => t,
    busy: null, act: actFn,
  };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}
function render(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => { root.render(node); });
  return {
    container,
    rerender(next: React.ReactNode) { act(() => { root.render(next); }); },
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
  c.querySelector('[role="alert"]')?.textContent ?? "";

const realNavigator = globalThis.navigator;
function stubClipboard(writeText: unknown) {
  Object.defineProperty(globalThis, "navigator", {
    value: writeText === undefined
      ? { userAgent: "test" }
      : { userAgent: "test", clipboard: { writeText } },
    configurable: true,
  });
}
afterEach(() => {
  Object.defineProperty(globalThis, "navigator", {
    value: realNavigator, configurable: true,
  });
});

/** Rotate succeeds and the shown-once secret is on screen. */
async function renderWithSecret(lang: "en" | "ar" = "en") {
  const actFn = vi.fn(async () => ({ secret: SECRET }));
  const view = render(
    React.createElement(WebhookSection, props(actFn, lang)),
  );
  const rotate = buttonByText(
    view.container, getDict(lang).automationWebhookRotate,
  );
  await act(async () => rotate!.click());
  await flush();
  expect(view.container.textContent).toContain(SECRET);
  return view;
}

describe("WebhookSection secret copy honesty", () => {
  it("rejected clipboard: alert beside the secret, never 'Copied', secret stays visible (EN)", async () => {
    stubClipboard(vi.fn(async () => { throw new Error("denied"); }));
    const { container, cleanup } = await renderWithSecret("en");
    try {
      const copy = buttonByText(container, getDict("en").automationWebhookCopy);
      await act(async () => copy!.click());
      await flush();
      for (const part of ["errorTitle","errorWhy","errorNext"] as const)
        expect(alertText(container)).toContain(getDict("en")[part]);
      expect(buttonByText(container, getDict("en").automationWebhookCopied))
        .toBeUndefined();
      // The secret must still be there to copy by hand — and the
      // advice must never be "reload" (that loses it forever).
      expect(container.textContent).toContain(SECRET);
      expect(alertText(container))
        .not.toContain(getDict("en").automationError);
    } finally { cleanup(); }
  });

  it("missing clipboard API: same honest alert, no uncaught throw (AR)", async () => {
    stubClipboard(undefined);
    const { container, cleanup } = await renderWithSecret("ar");
    try {
      const copy = buttonByText(container, getDict("ar").automationWebhookCopy);
      await act(async () => copy!.click());
      await flush();
      for (const part of ["errorTitle","errorWhy","errorNext"] as const)
        expect(alertText(container)).toContain(getDict("ar")[part]);
      expect(buttonByText(container, getDict("ar").automationWebhookCopied))
        .toBeUndefined();
      expect(container.textContent).toContain(SECRET);
    } finally { cleanup(); }
  });

  it("confirmed copy claims 'Copied' with no alert; a later failed copy retracts it", async () => {
    const writeText = vi.fn(async () => {});
    stubClipboard(writeText);
    const { container, cleanup } = await renderWithSecret("en");
    try {
      await act(async () =>
        buttonByText(container, getDict("en").automationWebhookCopy)!.click());
      await flush();
      expect(writeText).toHaveBeenCalledWith(SECRET);
      expect(buttonByText(container, getDict("en").automationWebhookCopied))
        .toBeTruthy();
      expect(alertText(container)).toBe("");
      // Clipboard now denied: the standing "Copied" claim is retracted.
      writeText.mockRejectedValueOnce(new Error("denied"));
      await act(async () =>
        buttonByText(container, getDict("en").automationWebhookCopied)!.click());
      await flush();
      for (const part of ["errorTitle","errorWhy","errorNext"] as const)
        expect(alertText(container)).toContain(getDict("en")[part]);
      expect(buttonByText(container, getDict("en").automationWebhookCopied))
        .toBeUndefined();
    } finally { cleanup(); }
  });
});

describe("WebhookSection create/rotate secret honesty", () => {
  it("success without a secret in the payload is an alert, not silent done", async () => {
    const actFn = vi.fn(async () => ({}));
    const { container, cleanup } = render(
      React.createElement(WebhookSection, props(actFn)),
    );
    try {
      await act(async () =>
        buttonByText(container, getDict("en").automationWebhookRotate)!
          .click());
      await flush();
      for (const part of ["errorTitle","errorWhy","errorNext"] as const)
        expect(alertText(container)).toContain(getDict("en")[part]);
      expect(container.textContent).not.toContain(SECRET);
    } finally { cleanup(); }
  });

  it("a rejecting act is an alert, not an unhandled rejection", async () => {
    const actFn = vi.fn(async () => { throw new Error("network"); });
    const { container, cleanup } = render(
      React.createElement(WebhookSection, props(actFn)),
    );
    try {
      await act(async () =>
        buttonByText(container, getDict("en").automationWebhookRotate)!
          .click());
      await flush();
      for (const part of ["errorTitle","errorWhy","errorNext"] as const)
        expect(alertText(container)).toContain(getDict("en")[part]);
    } finally { cleanup(); }
  });

  it("act returning null (parent already alerted) adds no second alert", async () => {
    const actFn = vi.fn(async () => null);
    const { container, cleanup } = render(
      React.createElement(WebhookSection, props(actFn)),
    );
    try {
      await act(async () =>
        buttonByText(container, getDict("en").automationWebhookRotate)!
          .click());
      await flush();
      expect(alertText(container)).toBe("");
    } finally { cleanup(); }
  });
});

describe("WebhookSection chosen endpoint honesty", () => {
  it("an endpoint switched off after being chosen is no longer the chosen one", async () => {
    const actFn = vi.fn(async () => null);
    const view = render(
      React.createElement(WebhookSection, props(actFn)),
    );
    try {
      const select = view.container.querySelector<HTMLSelectElement>(
        "#webhook-endpoint",
      )!;
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype, "value",
      )!.set!;
      await act(async () => {
        setter.call(select, "e2");
        select.dispatchEvent(new window.Event("change", { bubbles: true }));
      });
      await flush();
      expect(select.value).toBe("e2");
      // e2 is switched off (server truth arrives via props): the form
      // must fall back to an enabled endpoint, never submit e2.
      view.rerender(React.createElement(
        WebhookSection,
        props(actFn, "en", [endpoint("e1"), endpoint("e2", false)]),
      ));
      await flush();
      expect(
        view.container.querySelector<HTMLSelectElement>("#webhook-endpoint")!
          .value,
      ).toBe("e1");
      // And what would actually be submitted is the enabled endpoint,
      // never the switched-off e2 still sitting in state.
      const form = view.container.querySelector<HTMLSelectElement>(
        "#webhook-endpoint",
      )!.closest("form")!;
      await act(async () => {
        form.dispatchEvent(new window.Event("submit", {
          bubbles: true, cancelable: true,
        }));
      });
      await flush();
      expect(actFn).toHaveBeenCalledWith(
        "webhook-rule",
        expect.objectContaining({ endpointId: "e1" }),
        expect.anything(),
      );
    } finally { view.cleanup(); }
  });
});

describe("WebhookSection source pins", () => {
  it("no silent catch, no optional-chained clipboard, no reload advice guarding the secret", () => {
    const src = readFileSync(
      "src/app/settings/integrations/WebhookSection.tsx", "utf8",
    );
    expect(src).not.toContain(".catch(() => {})");
    expect(src).not.toContain("clipboard?.");
    // automationError says "Reload and try again" — reloading loses
    // the shown-once secret, so it must never guard this surface.
    expect(src).not.toContain("dict.automationError");
  });
});
