/**
 * Settings policy forms — no silent disappear (Lane B).
 *
 * DeadlineDispositionForm and WalkinPolicyForm used to self-fetch
 * the event just to re-check host + re-read their value, and any
 * failure (non-OK, network, malformed) left isHost !== true, so
 * the whole section silently vanished — no error, no retry —
 * while the rest of settings loaded fine. SettingsForm is already
 * the host gate, owns the load-failure notice + retry, and passes
 * the loaded value via initialValue; the forms render from props
 * and fetch only to save. A load failure therefore surfaces once,
 * honestly, at the SettingsForm level — never as a missing section.
 *
 * jsdom + mocked hostFetch, same pattern as
 * tests/organizer-silent-load-siblings.test.ts.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({
  hostFetch: hostFetchMock,
  getHostSecret: () => null,
  withHost: (p: string) => p,
  csrfHeaders: () => ({}),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import { DEFAULT_EVENT_THEME } from "@/lib/types";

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
  url: "http://localhost:3107/events/e1",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const DeadlineDispositionForm = (await import("@/components/DeadlineDispositionForm")).default;
const WalkinPolicyForm = (await import("@/components/settings/WalkinPolicyForm")).default;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}
function render(node: React.ReactNode, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: getDict(lang),
        children: node,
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
const radios = (c: HTMLElement, name: string) =>
  [...c.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
const saveButton = (
  c: HTMLElement,
  lang: "en" | "ar" = "en",
  label: string = getDict(lang).deadlineDispositionSave,
) =>
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === label,
  );

beforeEach(() => {
  hostFetchMock.mockReset();
  // Every load fails: the section must still render from props —
  // SettingsForm owns the load-failure notice, not a vanished form.
  hostFetchMock.mockRejectedValue(new Error("network down"));
});

describe("DeadlineDispositionForm renders from props", () => {
  it("shows the section with the prop value and never self-fetches", async () => {
    const { container, cleanup } = render(
      React.createElement(DeadlineDispositionForm, {
        eventId: "e1",
        initialValue: "approve-clean",
        baseTheme: DEFAULT_EVENT_THEME,
      }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").deadlineDispositionTitle);
      const [decline, approveClean] = radios(container, "deadline-disposition");
      expect(decline.checked).toBe(false);
      expect(approveClean.checked).toBe(true);
      expect(hostFetchMock).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it("save still PATCHes the chosen value, and only then fetches", async () => {
    hostFetchMock.mockImplementation((_path: string, _id: string, init?: { method?: string }) =>
      init?.method === "PATCH"
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ event: { id: "e1" } }) })
        : Promise.reject(new Error("network down")),
    );
    const { container, cleanup } = render(
      React.createElement(DeadlineDispositionForm, {
        eventId: "e1",
        initialValue: "decline",
        baseTheme: DEFAULT_EVENT_THEME,
      }),
    );
    try {
      await flush();
      await act(async () => radios(container, "deadline-disposition")[1].click());
      const btn = saveButton(container);
      expect(btn, "save button").toBeTruthy();
      await act(async () => btn!.click());
      await flush();
      expect(hostFetchMock).toHaveBeenCalledTimes(1);
      const [path, , init] = hostFetchMock.mock.calls[0];
      expect(path).toBe("/api/events/e1");
      expect(init.method).toBe("PATCH");
      expect(JSON.parse(init.body)).toEqual({ deadlineDisposition: "approve-clean" });
      expect(container.textContent).toContain(getDict("en").deadlineDispositionSaved);
    } finally {
      cleanup();
    }
  });
});

describe("WalkinPolicyForm renders from props", () => {
  it("shows the section with the prop value and never self-fetches (AR)", async () => {
    const { container, cleanup } = render(
      React.createElement(WalkinPolicyForm, {
        eventId: "e1",
        initialValue: "door-admits",
      }),
      "ar",
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("ar").rushPolicy);
      // Plain generic save — never the deadline rule's label.
      expect(getDict("ar").save).toBe("احفظ");
      const btn = saveButton(container, "ar", getDict("ar").save);
      expect(btn, "save button").toBeTruthy();
      expect(btn!.textContent?.trim()).not.toBe(
        getDict("ar").deadlineDispositionSave,
      );
      const checked = radios(container, "walkin-policy").map((r) => r.checked);
      expect(checked).toEqual([false, true, false]);
      expect(hostFetchMock).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it("save still PATCHes the chosen value, and only then fetches", async () => {
    hostFetchMock.mockImplementation((_path: string, _id: string, init?: { method?: string }) =>
      init?.method === "PATCH"
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ event: { id: "e1" } }) })
        : Promise.reject(new Error("network down")),
    );
    const { container, cleanup } = render(
      React.createElement(WalkinPolicyForm, {
        eventId: "e1",
        initialValue: "host-decides",
      }),
    );
    try {
      await flush();
      await act(async () => radios(container, "walkin-policy")[2].click());
      // Plain generic save — never "Save deadline rule".
      expect(getDict("en").save).toBe("Save");
      const btn = saveButton(container, "en", getDict("en").save);
      expect(btn, "save button").toBeTruthy();
      expect(btn!.textContent?.trim()).not.toBe(
        getDict("en").deadlineDispositionSave,
      );
      await act(async () => btn!.click());
      await flush();
      expect(hostFetchMock).toHaveBeenCalledTimes(1);
      const [path, , init] = hostFetchMock.mock.calls[0];
      expect(path).toBe("/api/events/e1");
      expect(init.method).toBe("PATCH");
      expect(JSON.parse(init.body)).toEqual({ walkinPolicy: "closed" });
      expect(container.textContent).toContain(getDict("en").rushSaved);
    } finally {
      cleanup();
    }
  });
});
