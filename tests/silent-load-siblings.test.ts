/**
 * Silent-load siblings — WeddingFilmSection / SeparateHallsSection /
 * useHostCalm freeze+print / door guest-refresh.
 *
 * Audit judgements (2026-12-23):
 *  - REAL: settings film load (legacy form + wedding/occasion editor
 *    shell) swallowed failure into an empty film. Legacy rich content
 *    vanished (hidden mode); worse, the shell marked itself loaded,
 *    so the first autosave PUT could overwrite the stored film with
 *    the empty one. Failure must say so, hold editing, offer retry.
 *  - REAL: SeparateHallsSection assignment load swallowed failure
 *    into zero guests/tables and zero counts. Must say so + retry;
 *    a thrown single assign must surface the existing error too.
 *  - REAL (small): door openGuest on a non-ok refetch returned
 *    silently — dead tap, and a 403 never re-locked the PIN gate
 *    (searchGuests already does). Fall back to the local row like
 *    the network-throw path; 403 re-locks; no local row = offline
 *    notice, never silence.
 *  - INTENTIONAL best-effort, characterisation-pinned: guest film
 *    fetch failure settles `known` with no film (invitation never
 *    blank, no internal copy to guests); door still-outside poll
 *    failure returns false for poller backoff and leaves the last
 *    numbers standing (scan keeps working offline).
 *  - ALREADY FIXED in tree, characterisation-pinned: useHostCalm
 *    load failure is error:"load" (freeze/print surfaces render
 *    LoadFailedNotice + retry, actions held) — see
 *    tests/host-calm-silent-failure.test.ts for the full proof.
 *
 * Existing dict keys only (loadFailedTitle/Why, tryAgain, offline*,
 * doorPinGateWrong — EN/AR pure). jsdom + mocked hostFetch/fetch,
 * same pattern as tests/silent-load-failures.test.ts. Cannot prove
 * a real browser failure — that is the live EN/AR mobile pass.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { readFileSync } from "node:fs";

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
import { AiAssistantProvider } from "@/features/ai-assistant";
import { getDict } from "@/lib/i18n";
import { emptyWeddingFilm } from "@/lib/shared/wedding-film";
import { defaultHallSections } from "@/lib/shared/hall-sections";
import type { VenueTheme } from "@/lib/types";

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
const WeddingFilmSettingsSection = (
  await import("@/components/settings/WeddingFilmSection")
).default;
const SeparateHallsSection = (
  await import("@/components/settings/SeparateHallsSection")
).default;
const { useWeddingFilm } = await import(
  "@/components/wedding-film/WeddingFilmSection"
);
const { useHostCalm } = await import("@/components/dashboard/useHostCalm");
const { useDoorGuestActions } = await import(
  "@/components/door/use-door-guest-actions"
);
const { useDoorMeta } = await import("@/components/door/use-door-meta");

const en = getDict("en");
const fail = (status = 500) =>
  Promise.resolve({ ok: false, status, json: async () => ({}) });
const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const theme = {
  bg: "#fff", surface: "#fff", ink: "#111", muted: "#666",
  gold: "#b08d3e", goldDeep: "#8a6d2f", burgundy: "#5e1224",
} as VenueTheme;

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
        children: React.createElement(AiAssistantProvider, null, node),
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
const retryButton = (c: HTMLElement, lang: "en" | "ar" = "en") =>
  [...c.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === getDict(lang).tryAgain,
  );

beforeEach(() => {
  hostFetchMock.mockReset();
  vi.unstubAllGlobals();
  // jsdom reports offline; the door tests exercise the online refetch.
  Object.defineProperty(window.navigator, "onLine", {
    value: true, configurable: true,
  });
  Object.defineProperty(globalThis.navigator, "onLine", {
    value: true, configurable: true,
  });
});

describe("settings film load failure — legacy form", () => {
  it("says the load failed with retry instead of hiding rich content; retry reveals it", async () => {
    let calls = 0;
    hostFetchMock.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? fail()
        : ok({ film: { ...emptyWeddingFilm(), storyEn: "We met in Alexandria" } });
    });
    const { container, cleanup } = render(
      React.createElement(WeddingFilmSettingsSection, {
        eventId: "e1", theme, eventType: "company",
      }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(en.loadFailedTitle);
      const btn = retryButton(container);
      expect(btn, "Try again button").toBeTruthy();
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(en.loadFailedTitle);
      const inputs = [...container.querySelectorAll("input")].map((i) => i.value);
      expect(inputs).toContain("We met in Alexandria");
    } finally {
      cleanup();
    }
  });
});

describe("settings film load failure — wedding editor shell", () => {
  it("holds editing on failure (no empty-film autosave) and retry loads the stored film", async () => {
    let filmCalls = 0;
    hostFetchMock.mockImplementation((path: string) => {
      if (path.includes("/wedding-film")) {
        filmCalls += 1;
        return filmCalls === 1
          ? Promise.reject(new Error("Failed to fetch"))
          : ok({ film: { ...emptyWeddingFilm(), enabled: true, storyEn: "Stored story" } });
      }
      // The shell also mounts DesignDirectionsPanel, whose /design
      // load must answer a well-formed head — since Inventory39 a
      // malformed {} is (correctly) its own load-failed notice,
      // which would outlive the film retry this test judges.
      if (path.includes("/design")) return ok({ head: null });
      return ok({});
    });
    const { container, cleanup } = render(
      React.createElement(WeddingFilmSettingsSection, {
        eventId: "e1", theme, eventType: "wedding",
        eventName: "Nour & Menna", eventDate: "2027-01-01T19:00:00.000Z",
      }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(en.loadFailedTitle);
      // Editing held: the film toggle must not be actionable on the
      // empty lie — an edit here autosaves over the stored film.
      const toggles = [...container.querySelectorAll('input[type="checkbox"]')];
      expect(toggles.every((t) => (t as HTMLInputElement).disabled)).toBe(true);
      const btn = retryButton(container);
      expect(btn, "Try again button").toBeTruthy();
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(en.loadFailedTitle);
      const enabled = [...container.querySelectorAll('input[type="checkbox"]')]
        .map((t) => (t as HTMLInputElement).checked);
      expect(enabled).toContain(true);
    } finally {
      cleanup();
    }
  });
});

describe("SeparateHallsSection assignment load failure", () => {
  it("says the load failed with retry instead of zero guests/counts; retry lists them", async () => {
    let calls = 0;
    hostFetchMock.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? fail()
        : ok({
            guests: [{ id: "g1", name: "Sara", sectionId: null, status: "CONFIRMED", partySize: 2 }],
            tables: [{ id: "t1", label: "Table 1", sectionId: null }],
          });
    });
    const { container, cleanup } = render(
      React.createElement(SeparateHallsSection, {
        eventId: "e1", initialValue: defaultHallSections(),
      }),
      "ar",
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("ar").loadFailedTitle);
      expect(container.textContent).not.toContain("Sara");
      const btn = retryButton(container, "ar");
      expect(btn, "Try again button (AR)").toBeTruthy();
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(getDict("ar").loadFailedTitle);
      expect(container.textContent).toContain("Sara");
      expect(container.textContent).toContain("Table 1");
    } finally {
      cleanup();
    }
  });

  it("a malformed 200 is the same honest failure, not zero counts", async () => {
    hostFetchMock.mockImplementation(() => ok({ guests: "nope", tables: [] }));
    const { container, cleanup } = render(
      React.createElement(SeparateHallsSection, {
        eventId: "e1", initialValue: defaultHallSections(),
      }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(en.loadFailedTitle);
      expect(retryButton(container)).toBeTruthy();
    } finally {
      cleanup();
    }
  });
});

describe("door guest-refresh (openGuest)", () => {
  const row = {
    guestId: "g1", guestName: "Sara", tableLabel: "T1", seatLabel: "1",
    partySize: 1, status: "CONFIRMED", meal: null, accessRequest: null,
    vip: false, groupName: null, isSample: false,
  };
  function doorCtx(over: Record<string, unknown> = {}) {
    return {
      eventId: "e1", dict: en, online: true, pin: "", setPin: vi.fn(),
      setUnlocked: vi.fn(), setPinError: vi.fn(),
      progress: { arrived: 0, expected: 1, list: [row] },
      code: "", setResult: vi.fn(), notice: null, setNotice: vi.fn(),
      query: "", setSearching: vi.fn(), searched: false, setSearched: vi.fn(),
      searchResults: [], setSearchResults: vi.fn(), setSelected: vi.fn(),
      manualBusy: false, setManualBusy: vi.fn(), setManualArm: vi.fn(),
      outbox: [], setQueuedGuest: vi.fn(), arrivedList: [], finished: false,
      refreshPending: vi.fn(), refreshStillOutside: vi.fn(async () => true),
      sync: vi.fn(async () => true), outsideParty: null, expected: 1,
      doorSection: null, claimDoorCard: () => () => true,
      setBusy: vi.fn(), setQueuedCode: vi.fn(),
      ...over,
    };
  }
  function probe(ctx: Record<string, unknown>) {
    let actions: ReturnType<typeof useDoorGuestActions> | null = null;
    function Probe() {
      actions = useDoorGuestActions(ctx as never);
      return null;
    }
    const r = render(React.createElement(Probe));
    return { ...r, actions: () => actions! };
  }

  it("non-ok refetch opens the local row instead of a silent dead tap", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => fail(500)));
    const ctx = doorCtx();
    const { actions, cleanup } = probe(ctx);
    try {
      await act(async () => actions().openGuest("g1"));
      expect(ctx.setSelected).toHaveBeenCalledWith(
        expect.objectContaining({ guestId: "g1", guestName: "Sara" }),
      );
    } finally {
      cleanup();
    }
  });

  it("403 refetch re-locks the PIN gate like search does", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => fail(403)));
    const ctx = doorCtx();
    const { actions, cleanup } = probe(ctx);
    try {
      await act(async () => actions().openGuest("g1"));
      expect(ctx.setUnlocked).toHaveBeenCalledWith(false);
      expect(ctx.setPinError).toHaveBeenCalledWith(en.doorPinGateWrong);
    } finally {
      cleanup();
    }
  });

  it("non-ok with no local row says offline instead of silence", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => fail(500)));
    const ctx = doorCtx({ progress: { arrived: 0, expected: 0, list: [] } });
    const { actions, cleanup } = probe(ctx);
    try {
      await act(async () => actions().openGuest("gone"));
      expect(ctx.setNotice).toHaveBeenCalledWith(
        expect.objectContaining({ title: en.offlineTitle }),
      );
    } finally {
      cleanup();
    }
  });
});

describe("intentional best-effort — characterisation", () => {
  it("guest film fetch failure settles known with no film (invitation never blank)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    let seen: ReturnType<typeof useWeddingFilm> | null = null;
    function Probe() {
      seen = useWeddingFilm("e1");
      return null;
    }
    const { cleanup } = render(React.createElement(Probe));
    try {
      await flush();
      expect(seen!.known).toBe(true);
      expect(seen!.film).toBeNull();
    } finally {
      cleanup();
    }
  });

  it("door still-outside poll failure returns false and leaves numbers standing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => fail(500)));
    const setProgress = vi.fn();
    let meta: ReturnType<typeof useDoorMeta> | null = null;
    function Probe() {
      meta = useDoorMeta({
        eventId: "e1", dict: en, pin: "", setProgress,
        setOutbox: vi.fn(),
      } as never);
      return null;
    }
    const { cleanup } = render(React.createElement(Probe));
    try {
      let result: boolean | undefined;
      await act(async () => { result = await meta!.refreshStillOutside(); });
      expect(result).toBe(false);
      expect(setProgress).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it("useHostCalm load failure is error 'load', never never-frozen/never-printed", async () => {
    hostFetchMock.mockImplementation(() => fail());
    let calm: ReturnType<typeof useHostCalm> | null = null;
    function Probe() {
      calm = useHostCalm("e1");
      return null;
    }
    const { cleanup } = render(React.createElement(Probe));
    try {
      await flush();
      expect(calm!.error).toBe("load");
      expect(typeof calm!.retry).toBe("function");
    } finally {
      cleanup();
    }
  });
});

describe("structural pins — no silent load return remains in the fixed siblings", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("fixed surfaces carry no bare silent catch on their loads", () => {
    expect(read("src/components/settings/WeddingFilmSection.tsx"))
      .not.toContain(".catch(() => {})");
    expect(read("src/components/settings/SeparateHallsSection.tsx"))
      .not.toContain(".catch(() => {})");
    expect(read("src/components/settings/InvitationEditorShell.tsx"))
      .not.toContain(".catch(() => setLoaded(true))");
    expect(read("src/components/door/use-door-guest-actions.ts"))
      .not.toContain("if (!res.ok) return;");
  });
  it("freeze/print surfaces render the shared load-failed notice with retry", () => {
    for (const f of [
      "src/components/dashboard/CateringFreeze.tsx",
      "src/components/dashboard/PrintSection.tsx",
    ]) {
      expect(read(f), f).toContain("LoadFailedNotice");
      expect(read(f), f).toContain("onCalmRetry");
    }
  });
  it("reused EN/AR copy stays language-pure", () => {
    expect(en.loadFailedTitle).not.toMatch(/[؀-ۿ]/);
    expect(getDict("ar").loadFailedTitle).toMatch(/[؀-ۿ]/);
    expect(getDict("ar").offlineTitle).toMatch(/[؀-ۿ]/);
    expect(getDict("ar").doorPinGateWrong).toMatch(/[؀-ۿ]/);
  });
});
