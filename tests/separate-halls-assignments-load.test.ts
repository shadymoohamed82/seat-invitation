/**
 * Inventory33 lane B — SeparateHallsSection assignment self-fetch.
 *
 * The hallSections value itself already renders from props
 * (SettingsForm owns that load + failure, Inventory32 pattern).
 * The remaining self-fetch is the assignment list (guests/tables),
 * whose failure already says so with retry
 * (tests/silent-load-siblings.test.ts). Three residual defects:
 *  - PENDING read as zero: before the first assignment load lands,
 *    counts rendered from the empty initial list ("Arrived 0")
 *    and no guest rows — indistinguishable from truly none.
 *  - A failed RELOAD (after a save) hid the known assignment
 *    list behind the notice — known values must stay, notice
 *    above them (the SettingsForm pattern).
 *  - The reload effect keyed on the `saved` boolean, so the
 *    first keystroke after a save (saved true -> false) refetched
 *    the whole event; a failure then hid the list mid-typing.
 *    Reload belongs to a completed save, not to editing.
 *
 * jsdom + mocked hostFetch, same pattern as
 * tests/silent-load-siblings.test.ts. Existing dict keys only.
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
import { defaultHallSections } from "@/lib/shared/hall-sections";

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
const SeparateHallsSection = (
  await import("@/components/settings/SeparateHallsSection")
).default;

const en = getDict("en");
const fail = (status = 500) =>
  Promise.resolve({ ok: false, status, json: async () => ({}) });
const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const assignments = {
  guests: [{ id: "g1", name: "Sara", sectionId: null, status: "CONFIRMED", partySize: 2 }],
  tables: [{ id: "t1", label: "Table 1", sectionId: null }],
};

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}
function render() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: "en",
        initialDict: en,
        children: React.createElement(SeparateHallsSection, {
          eventId: "e1",
          initialValue: defaultHallSections(),
        }),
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
/** Type into the first hall's name field (enables the save button). */
function editHallName(container: HTMLElement, value: string) {
  const input = container.querySelector<HTMLInputElement>("fieldset input");
  expect(input, "hall name input").toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, "value",
  )!.set!;
  act(() => {
    setter.call(input, value);
    input!.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function clickSave(container: HTMLElement) {
  const btn = [...container.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(en.deadlineDispositionSave),
  );
  expect(btn, "save button").toBeTruthy();
  expect(btn!.disabled).toBe(false);
  await act(async () => btn!.click());
  await flush();
}

// Braces matter: returning the mock would make vitest call it as
// teardown and await the deliberately pending fetch (60s hook).
beforeEach(() => { hostFetchMock.mockReset(); });

describe("SeparateHallsSection assignment load honesty", () => {
  it("pending first load is busy, never zero counts or an empty list", async () => {
    const resolvers: ((v: unknown) => void)[] = [];
    hostFetchMock.mockImplementation(
      () => new Promise((res) => { resolvers.push(res); }),
    );
    const { container, cleanup } = render();
    try {
      // No flush: effects already ran inside render's act, and an
      // async act would wait on the deliberately pending fetch.
      expect(container.textContent).not.toContain(`${en.arrived} 0`);
      expect(container.textContent).not.toContain(en.sepHallsAssignSelected);
      expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    } finally {
      // Settle inside act so React's async-work tracking closes;
      // leaving the fetch pending hangs unmount/hook teardown.
      const response = await ok(assignments);
      await act(async () => { for (const r of resolvers) r(response); });
      cleanup();
    }
  });

  it("a failed reload after save keeps the known list, notice above it", async () => {
    let gets = 0;
    hostFetchMock.mockImplementation(
      (_url: string, _id: string, opts?: { method?: string }) => {
        if (opts?.method === "PATCH") return ok({});
        gets += 1;
        return gets === 1 ? ok(assignments) : fail();
      },
    );
    const { container, cleanup } = render();
    try {
      await flush();
      expect(container.textContent).toContain("Sara");
      editHallName(container, "Men's hall east");
      await clickSave(container);
      expect(gets).toBe(2);
      expect(container.textContent).toContain(en.loadFailedTitle);
      // Known assignments stay visible under the notice.
      expect(container.textContent).toContain("Sara");
      expect(container.textContent).toContain("Table 1");
    } finally {
      cleanup();
    }
  });

  it("typing after a save does not refetch assignments", async () => {
    let gets = 0;
    hostFetchMock.mockImplementation(
      (_url: string, _id: string, opts?: { method?: string }) => {
        if (opts?.method === "PATCH") return ok({});
        gets += 1;
        return ok(assignments);
      },
    );
    const { container, cleanup } = render();
    try {
      await flush();
      expect(gets).toBe(1);
      editHallName(container, "Men's hall east");
      await clickSave(container);
      expect(gets).toBe(2);
      editHallName(container, "Men's hall east wing");
      await flush();
      expect(gets).toBe(2);
      expect(container.textContent).toContain("Sara");
    } finally {
      cleanup();
    }
  });
});
