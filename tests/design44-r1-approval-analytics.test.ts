// @vitest-environment jsdom
/**
 * Design44 R1 — silent-failure lane.
 * (1) ApprovalQueue: a malformed 200 (missing/non-array
 *     holdRequests, or a malformed row) is a named load failure
 *     with an in-place retry — never an empty/invisible queue,
 *     and a failed refresh keeps the last known list on screen.
 * (2) AnalyticsLoader: a failed/malformed analysis load names
 *     the failure AND offers Try again in place (EN/AR via the
 *     shared LoadFailedNotice keys — no new dict keys).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const hostFetch = vi.fn();
vi.mock("@/lib/host-client", () => ({
  hostFetch: (...args: unknown[]) => hostFetch(...args),
  withHost: (url: string) => url,
  csrfHeaders: () => ({}),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

import "@/lib/i18n";
import { getDict } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import ApprovalQueue from "@/components/dashboard/ApprovalQueue";
import AnalyticsLoader from "@/app/agent/approvals/AnalyticsLoader";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
const en = getDict("en");
const ar = getDict("ar");
const theme = { gold: "#c9a227", surface: "#fff" } as never;

const okJson = (body: unknown) => ({
  ok: true, status: 200, json: async () => body,
});
const request = {
  id: "r1", guestName: "Sara Ahmed", partySize: 2,
  seatLabel: "Seat 3", tableLabel: "Table 1",
  createdAt: "2027-02-01T10:00:00.000Z",
  flags: { hard: false, soft: false, reasons: [] },
};
const validAnalysis = {
  analysis: {
    funnel: [{ stage: "invited", people: 3, pctOfInvited: 100 }],
    response: { responseRatePct: 50 },
    capacity: { effectiveCapacity: null },
    meals: { options: [] },
    seating: { hasSeating: false },
    sections: [], risks: [], suggestions: [],
  },
};

let container: HTMLDivElement;
let root: Root;

async function mount(lang: "en" | "ar", el: React.ReactElement) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(LanguageProvider, {
      initialLang: lang, initialDict: getDict(lang), children: el,
    } as never));
  });
  // Flush the mount fetch + its state updates.
  await act(async () => {});
  return container;
}

async function rerender(lang: "en" | "ar", el: React.ReactElement) {
  await act(async () => {
    root.render(React.createElement(LanguageProvider, {
      initialLang: lang, initialDict: getDict(lang), children: el,
    } as never));
  });
  await act(async () => {});
}

function retryButton(label: string): HTMLButtonElement {
  const btn = [...container.querySelectorAll("button")]
    .find((b) => b.textContent?.trim() === label);
  expect(btn, `retry button "${label}"`).toBeTruthy();
  return btn as HTMLButtonElement;
}

async function clickRetry(label: string) {
  await act(async () => { retryButton(label).click(); });
  await act(async () => {});
}

const queueEl = (refreshSignal: number, onCountChange = vi.fn()) =>
  React.createElement(ApprovalQueue, {
    eventId: "e1", theme, refreshSignal, active: true, onCountChange,
  } as never);

beforeEach(() => { hostFetch.mockReset(); vi.unstubAllGlobals(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  container?.remove();
});

describe("ApprovalQueue malformed 200 is a named failure, not empty", () => {
  it("missing holdRequests: failure notice + retry, no empty claim, retry recovers", async () => {
    const onCountChange = vi.fn();
    hostFetch.mockResolvedValueOnce(okJson({}));
    await mount("en", queueEl(0, onCountChange));
    expect(container.textContent).toContain(en.loadFailedTitle);
    expect(container.textContent).not.toContain(en.queueEmpty);
    // The malformed body must not report a real count of zero.
    expect(onCountChange).not.toHaveBeenCalled();

    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [] }));
    await clickRetry(en.tryAgain);
    expect(container.textContent).not.toContain(en.loadFailedTitle);
    expect(onCountChange).toHaveBeenCalledWith(0);
  });

  it("non-array / malformed rows are failures too (AR notice)", async () => {
    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: "nope" }));
    await mount("ar", queueEl(0));
    expect(container.textContent).toContain(ar.loadFailedTitle);
    expect(container.textContent).not.toContain(ar.queueEmpty);
    retryButton(ar.tryAgain);

    hostFetch.mockResolvedValueOnce(
      okJson({ holdRequests: [{ id: "r1" }] }),
    );
    await clickRetry(ar.tryAgain);
    // Still malformed (row missing fields the queue renders):
    // still a named failure, never a crash or an empty queue.
    expect(container.textContent).toContain(ar.loadFailedTitle);
    expect(container.textContent).not.toContain(ar.queueEmpty);
  });

  it("failed refresh keeps the known list beside the retry notice", async () => {
    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [request] }));
    await mount("en", queueEl(0));
    expect(container.textContent).toContain("Sara Ahmed");

    hostFetch.mockResolvedValueOnce(okJson({ unexpected: true }));
    await rerender("en", queueEl(1));
    expect(container.textContent).toContain("Sara Ahmed");
    expect(container.textContent).toContain(en.loadFailedTitle);

    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [request] }));
    await clickRetry(en.tryAgain);
    expect(container.textContent).toContain("Sara Ahmed");
    expect(container.textContent).not.toContain(en.loadFailedTitle);
  });
});

describe("AnalyticsLoader failure offers in-place retry", () => {
  const loaderEl = (lang: "en" | "ar") =>
    React.createElement(AnalyticsLoader, {
      dict: getDict(lang), lang,
      selection: {
        events: [{ id: "e1", name: "Sara & Omar" }],
        loadError: false, eventId: "e1", onEventChange: () => {},
      },
    } as never);

  it("HTTP failure: named notice + Try again re-runs the same load", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
      .mockResolvedValueOnce(okJson(validAnalysis));
    vi.stubGlobal("fetch", fetchMock);
    await mount("en", loaderEl("en"));
    expect(container.textContent).toContain(en.loadFailedTitle);
    expect(container.textContent).not.toContain(en.agentAnalyticsTitle);

    await clickRetry(en.tryAgain);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain("/api/agent/analytics/e1");
    expect(container.textContent).toContain(en.agentAnalyticsTitle);
    expect(container.textContent).not.toContain(en.loadFailedTitle);
  });

  it("malformed 200: AR notice + retry, then the panel renders", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(okJson({ analysis: { funnel: [] } }))
      .mockResolvedValueOnce(okJson(validAnalysis));
    vi.stubGlobal("fetch", fetchMock);
    await mount("ar", loaderEl("ar"));
    expect(container.textContent).toContain(ar.loadFailedTitle);
    expect(container.textContent).not.toContain(ar.agentAnalyticsTitle);

    await clickRetry(ar.tryAgain);
    expect(container.textContent).toContain(ar.agentAnalyticsTitle);
    expect(container.textContent).not.toContain(ar.loadFailedTitle);
  });
});
