/**
 * ClientLabelEditor silent-failure audit (Inventory39 lane A).
 *
 * The editor has no client load — initialLabel is a server prop,
 * so a load failure cannot read as "no label" here (pinned
 * below: mount renders the known chip, fetches nothing).
 *
 * The save was silent: a non-ok PUT did nothing at all, and a
 * thrown fetch/json was an unhandled rejection — the organizer
 * could not tell the label had NOT saved. After: the failure is
 * named in place (existing errorTitle/errorNext EN/AR, zero new
 * dict keys), the draft and the known label are retained, Save /
 * Clear stay live as the retry, and a router.refresh() failure
 * after a confirmed save cannot un-save or misreport the label
 * the server already returned.
 *
 * jsdom pattern as tests/dashboard-poll-stale-honesty.test.ts.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

const refreshMock = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: () => {} }),
}));
vi.mock("@/lib/host-client", () => ({
  csrfHeaders: () => ({}),
}));

import { getDict } from "@/lib/i18n";
import ClientLabelEditor from "@/app/home/ClientLabelEditor";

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

const ok = (label: string | null) =>
  Promise.resolve({ ok: true, status: 200, json: async () => ({ label }) });
const fail = () =>
  Promise.resolve({ ok: false, status: 500, json: async () => ({}) });

function render(lang: "en" | "ar", initialLabel: string | null) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(ClientLabelEditor, {
        eventId: "e1",
        initialLabel,
        dict: getDict(lang),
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

const button = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent?.includes(text));

async function click(el: HTMLElement) {
  await act(async () => el.click());
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    dom.window.HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}

afterEach(() => {
  refreshMock.mockReset();
  vi.unstubAllGlobals();
});

describe("ClientLabelEditor — a failed save is named, never silent", () => {
  it("mount shows the known label and fetches nothing (no client load to fail empty)", () => {
    const fetchMock = vi.fn(() => fail());
    vi.stubGlobal("fetch", fetchMock);
    const { container, cleanup } = render("en", "Acme Weddings");
    try {
      expect(container.textContent).toContain("Acme Weddings");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally { cleanup(); }
  });

  it("EN: PUT 500 names the failure in place, keeps the draft, Save retries to success", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", () => (++calls === 1 ? fail() : ok("Beta Co")));
    const { container, cleanup } = render("en", null);
    try {
      await click(button(container, "Client label")!);
      const input = container.querySelector("input")!;
      type(input, "Beta Co");
      await click(button(container, "Save label")!);
      const alert = container.querySelector('[role="alert"]');
      expect(alert, "failure named in place").toBeTruthy();
      expect(alert!.textContent).toContain("Something went wrong");
      expect(alert!.textContent).toContain("Try again");
      // Draft retained, editor still open, retry live.
      expect(container.querySelector("input")!.value).toBe("Beta Co");
      expect(button(container, "Save label")!.disabled).toBe(false);
      await click(button(container, "Save label")!);
      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(container.textContent).toContain("Beta Co");
      expect(button(container, "Edit label")).toBeTruthy();
    } finally { cleanup(); }
  });

  it("AR: thrown fetch names the failure in Arabic, known label and draft retained", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    const { container, cleanup } = render("ar", "شركة النور");
    try {
      await click(button(container, "عدّل الاسم")!);
      const input = container.querySelector("input")!;
      type(input, "شركة النور الجديدة");
      await click(button(container, "احفظ الاسم")!);
      const alert = container.querySelector('[role="alert"]');
      expect(alert, "failure named in place").toBeTruthy();
      expect(alert!.textContent).toContain("حصلت مشكلة");
      expect(alert!.textContent).toContain("حاول تاني");
      expect(container.querySelector("input")!.value).toBe("شركة النور الجديدة");
      // Clear still offered => the known label was not dropped.
      expect(button(container, "امسح")).toBeTruthy();
      expect(button(container, "احفظ الاسم")!.disabled).toBe(false);
    } finally { cleanup(); }
  });

  it("EN: failed Clear keeps the label and names it; retrying Clear succeeds", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", () => (++calls === 1 ? fail() : ok(null)));
    const { container, cleanup } = render("en", "Acme Weddings");
    try {
      await click(button(container, "Edit label")!);
      await click(button(container, "Clear")!);
      expect(container.querySelector('[role="alert"]')?.textContent)
        .toContain("Something went wrong");
      expect(container.querySelector("input")!.value).toBe("Acme Weddings");
      expect(button(container, "Clear")).toBeTruthy();
      await click(button(container, "Clear")!);
      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(container.textContent).not.toContain("Acme Weddings");
      expect(button(container, "Client label")).toBeTruthy();
    } finally { cleanup(); }
  });

  it("router.refresh() throwing after a confirmed save keeps the saved label, no false failure", async () => {
    refreshMock.mockImplementation(() => { throw new Error("refresh blew up"); });
    vi.stubGlobal("fetch", () => ok("Gamma Ltd"));
    const { container, cleanup } = render("en", null);
    try {
      await click(button(container, "Client label")!);
      type(container.querySelector("input")!, "Gamma Ltd");
      await click(button(container, "Save label")!);
      expect(container.textContent).toContain("Gamma Ltd");
      expect(container.querySelector('[role="alert"]')).toBeNull();
      // Reopening must not surface a stale failure for a saved label.
      await click(button(container, "Edit label")!);
      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(container.querySelector("input")!.value).toBe("Gamma Ltd");
    } finally { cleanup(); }
  });
});
