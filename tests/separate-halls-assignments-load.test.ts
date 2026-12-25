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
  // Plain generic save — never "Save deadline rule".
  const btn = [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === en.save,
  );
  expect(btn, "save button").toBeTruthy();
  expect(btn!.textContent?.trim()).not.toBe(en.deadlineDispositionSave);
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
        if (opts?.method === "PATCH") return ok({ event: { id: "e1" } });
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
        if (opts?.method === "PATCH") return ok({ event: { id: "e1" } });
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

/**
 * Lane D residuals — freshness while Night stays mounted (hidden
 * rooms stay mounted, so arrivals/guests changed elsewhere never
 * arrived except save/remount) and the selected set keeping ids a
 * reload dropped (invisible selected count, ghost ids in bulk).
 */
describe("SeparateHallsSection freshness + selection pruning", () => {
  const twoGuests = {
    guests: [
      { id: "g1", name: "Sara", sectionId: null, status: "CONFIRMED", partySize: 2 },
      { id: "g2", name: "Omar", sectionId: null, status: "CONFIRMED", partySize: 1 },
    ],
    tables: [],
  };
  function check(container: HTMLElement, name: string) {
    const box = container.querySelector<HTMLInputElement>(
      `input[type="checkbox"][aria-label="${name}"]`,
    );
    expect(box, `checkbox ${name}`).toBeTruthy();
    act(() => box!.click());
  }
  const selectedText = (n: number) =>
    en.guestSelectedCount.replace("{n}", String(n));

  it("prunes selected ids a reload no longer lists", async () => {
    let gets = 0;
    hostFetchMock.mockImplementation(
      (_url: string, _id: string, opts?: { method?: string }) => {
        if (opts?.method === "PATCH") return ok({ event: { id: "e1" } });
        gets += 1;
        // Reload after save: Omar was deleted elsewhere.
        return ok(gets === 1 ? twoGuests : { guests: [twoGuests.guests[0]], tables: [] });
      },
    );
    const { container, cleanup } = render();
    try {
      await flush();
      check(container, "Sara");
      check(container, "Omar");
      expect(container.textContent).toContain(selectedText(2));
      editHallName(container, "Men's hall east");
      await clickSave(container);
      expect(container.textContent).not.toContain("Omar");
      // The count must name only guests still on screen — no ghost.
      expect(container.textContent).toContain(selectedText(1));
      expect(container.textContent).not.toContain(selectedText(2));
    } finally {
      cleanup();
    }
  });

  it("version poll refetches assignments when arrivals move the fingerprint", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    let version = "a";
    let payload: unknown = twoGuests;
    let eventGets = 0;
    hostFetchMock.mockImplementation((url: string) => {
      if (url.endsWith("/version")) return ok({ version });
      eventGets += 1;
      return ok(payload);
    });
    const { container, cleanup } = render();
    try {
      await flush();
      expect(container.textContent).toContain("Omar");
      // First tick only takes the baseline — no full refetch.
      await act(async () => { vi.advanceTimersByTime(3_600); });
      await flush();
      expect(eventGets).toBe(1);
      // Omar arrives at the door; a new guest is added elsewhere.
      version = "b";
      payload = {
        guests: [
          twoGuests.guests[0],
          { ...twoGuests.guests[1], status: "ARRIVED" },
          { id: "g3", name: "Laila", sectionId: null, status: "CONFIRMED", partySize: 1 },
        ],
        tables: [],
      };
      await act(async () => { vi.advanceTimersByTime(3_600); });
      await flush();
      expect(eventGets).toBe(2);
      expect(container.textContent).toContain("Laila");
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it("a failed version poll says so above the known list, never silent stale", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    hostFetchMock.mockImplementation((url: string) =>
      url.endsWith("/version") ? fail() : ok(twoGuests),
    );
    const { container, cleanup } = render();
    try {
      await flush();
      expect(container.textContent).toContain("Sara");
      expect(container.textContent).not.toContain(en.loadFailedTitle);
      await act(async () => { vi.advanceTimersByTime(3_600); });
      await flush();
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(container.textContent).toContain("Sara");
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it("hidden tab skips the version poll", async () => {
    vi.useFakeTimers();
    let versionGets = 0;
    hostFetchMock.mockImplementation((url: string) => {
      if (url.endsWith("/version")) { versionGets += 1; return ok({ version: "a" }); }
      return ok(twoGuests);
    });
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    const { cleanup } = render();
    try {
      await flush();
      await act(async () => { vi.advanceTimersByTime(7_200); });
      await flush();
      expect(versionGets).toBe(0);
    } finally {
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      cleanup();
      vi.useRealTimers();
    }
  });

  it("window focus refetches — catches section edits the fingerprint cannot see", async () => {
    let payload: unknown = twoGuests;
    hostFetchMock.mockImplementation((url: string) =>
      url.endsWith("/version") ? ok({ version: "a" }) : ok(payload),
    );
    const { container, cleanup } = render();
    try {
      await flush();
      const select = () =>
        container.querySelector<HTMLSelectElement>('select[aria-label="Sara"]');
      expect(select()!.value).toBe("");
      // Another organizer assigns Sara to the men's hall; the
      // fingerprint carries no sectionId, so only focus sees it.
      payload = {
        guests: [{ ...twoGuests.guests[0], sectionId: "men" }, twoGuests.guests[1]],
        tables: [],
      };
      await act(async () => { window.dispatchEvent(new window.Event("focus")); });
      await flush();
      expect(select()!.value).toBe("men");
    } finally {
      cleanup();
    }
  });

  it("a reload that started before an assign cannot clobber it", async () => {
    let releaseReload: ((v: unknown) => void) | null = null;
    let eventGets = 0;
    hostFetchMock.mockImplementation(
      (url: string, _id: string, opts?: { method?: string }) => {
        if (url.endsWith("/version")) return ok({ version: "a" });
        if (opts?.method === "POST") return ok({ assigned: true, count: 1 });
        eventGets += 1;
        if (eventGets === 2)
          return new Promise((res) => { releaseReload = res; });
        // First load unassigned; the guard's re-run sees the assign.
        return ok(eventGets === 1 ? twoGuests : {
          guests: [{ ...twoGuests.guests[0], sectionId: "men" }, twoGuests.guests[1]],
          tables: [],
        });
      },
    );
    const { container, cleanup } = render();
    try {
      await flush();
      // Focus starts a reload that hangs; meanwhile Sara is assigned.
      act(() => { window.dispatchEvent(new window.Event("focus")); });
      const select = container.querySelector<HTMLSelectElement>('select[aria-label="Sara"]');
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype, "value",
      )!.set!;
      await act(async () => {
        setter.call(select, "men");
        select!.dispatchEvent(new window.Event("change", { bubbles: true }));
      });
      await flush();
      expect(select!.value).toBe("men");
      // The stale reload lands with the pre-assign list: it must
      // not revert Sara, and a fresh load must follow it.
      const stale = await ok(twoGuests);
      await act(async () => { releaseReload!(stale); });
      await flush();
      expect(eventGets).toBe(3);
      expect(
        container.querySelector<HTMLSelectElement>('select[aria-label="Sara"]')!.value,
      ).toBe("men");
    } finally {
      cleanup();
    }
  });
});
