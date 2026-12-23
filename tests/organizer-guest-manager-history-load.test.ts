/**
 * GuestManager bulk-history load honesty (Card A, 2026-12-23).
 *
 * The main guest load already fails honestly (silent-load-failures).
 * The bulk-history (audit) load did not: a 500 / network throw was
 * swallowed, so "no recent bulk changes" (empty) or a stale list was
 * presented as truth. A permission refusal (401/403 — team member, audit
 * is host-only) stays hidden: that is permission-true, not a failure.
 * Any other failure says so with existing dict keys
 * (guestBulkHistory + loadFailedWhy + tryAgain, EN + AR) and retry
 * re-runs the same history load; success clears the notice.
 *
 * jsdom + mocked hostFetch, same pattern as
 * tests/silent-load-failures.test.ts. Cannot prove a real browser
 * load failure — that is the live EN/AR mobile pass.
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
  url: "http://localhost:3107/events/e1",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const GuestManager = (await import("@/components/GuestManager")).default;

const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const status = (code: number) =>
  Promise.resolve({ ok: false, status: code, json: async () => ({}) });

const EVENT_OK = {
  event: { name: "Nour & Menna", mealOptions: [], mealOptionsAr: [], venueId: null },
  guests: [],
  host: true,
  hasHostSecret: true,
};

/** Route by URL: event load always lands; audit behaviour is the variable. */
function routeAudit(audit: () => Promise<unknown>) {
  hostFetchMock.mockImplementation((path: string) =>
    path.endsWith("/audit") ? audit() : ok(EVENT_OK),
  );
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}
function render(lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: getDict(lang),
        children: React.createElement(GuestManager, { eventId: "e1", embedded: true }),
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
function retryButton(container: HTMLElement, lang: "en" | "ar" = "en") {
  const label = getDict(lang).tryAgain;
  return [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === label,
  );
}

beforeEach(() => {
  hostFetchMock.mockReset();
});

describe("GuestManager bulk-history load failure", () => {
  it("audit 500 is said with retry — never silent empty history — and retry recovers", async () => {
    let auditFails = true;
    routeAudit(() => (auditFails ? status(500) : ok({ audit: [] })));
    const { container, cleanup } = render();
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").guestBulkHistory);
      expect(container.textContent).toContain(getDict("en").loadFailedWhy);
      const btn = retryButton(container);
      expect(btn, "Try again button").toBeTruthy();
      auditFails = false;
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(getDict("en").loadFailedWhy);
    } finally {
      cleanup();
    }
  });

  it("audit network throw is the same honest failure, in Arabic", async () => {
    routeAudit(() => Promise.reject(new Error("Failed to fetch")));
    const { container, cleanup } = render("ar");
    try {
      await flush();
      expect(container.textContent).toContain(getDict("ar").guestBulkHistory);
      expect(container.textContent).toContain(getDict("ar").loadFailedWhy);
      expect(retryButton(container, "ar")).toBeTruthy();
      expect(container.textContent).not.toContain("Failed to fetch");
      expect(container.textContent).not.toContain(getDict("en").loadFailedWhy);
    } finally {
      cleanup();
    }
  });

  it("audit 403 (team member — audit is host-only) stays hidden, not an error", async () => {
    routeAudit(() => status(403));
    const { container, cleanup } = render();
    try {
      await flush();
      expect(container.textContent).not.toContain(getDict("en").loadFailedWhy);
      expect(retryButton(container)).toBeFalsy();
    } finally {
      cleanup();
    }
  });
});

describe("structural pins — extraction + no silent history catch", () => {
  it("GuestManager is back under the size bar (target ≤585)", () => {
    const text = readFileSync("src/components/GuestManager.tsx", "utf8");
    const lines = text.endsWith("\n")
      ? text.split("\n").length - 1
      : text.split("\n").length;
    expect(lines).toBeLessThanOrEqual(585);
  });
  it("no silent history-load catch remains in GuestManager or its extraction", () => {
    const manager = readFileSync("src/components/GuestManager.tsx", "utf8");
    expect(manager).not.toContain("failing to load never blocks bulk");
    const hook = readFileSync("src/components/guests/use-guest-bulk.ts", "utf8");
    expect(hook).not.toContain("failing to load never blocks bulk");
    expect(hook).toContain("historyFailed");
  });
});
