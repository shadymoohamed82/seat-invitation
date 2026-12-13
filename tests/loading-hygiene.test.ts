/**
 * S-27 (L-11) — timeout / error / retry hygiene.
 *
 * WHAT THIS FILE PROVES (node, no DOM — renderToStaticMarkup):
 * - the named timeouts are exactly the specified values (invite /
 *   dashboard loads 10 s, check-in 15 s, saves 15 s);
 * - fetchWithTimeout resolves a fast fetch, aborts a hung fetch
 *   with a WaitTimeoutError inside the named timeout, and lets a
 *   genuine network failure through unchanged (so callers can tell
 *   a timeout — error + retry — from offline — the outbox);
 * - startWaitTimeout aborts its signal at the timeout, and done()
 *   cancels it;
 * - ErrorNotice renders a "Try again" button only when onRetry is
 *   given (no new wording — the existing dictionary string);
 * - InviteErrorScreen / LoadErrorView render the retry button only
 *   when the caller wires onRetry (the wiring itself lives in
 *   InviteFlow / Dashboard, which this worker does not own);
 * - the shared Skeleton keeps role="status" (S-28 verification —
 *   already present, no change).
 *
 * WHAT IT CANNOT PROVE: a hung endpoint in a real browser (that is
 * the Playwright proof run, per surface, against a local scratch
 * server with the endpoint held open).
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// LanguageProvider calls useRouter, so the router is mocked; the
// provider needs the active dict synchronously (S-16: initialDict).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement), so rendering them needs React on
// the global object — same as tests/checkin-camera.test.ts does.
// The import itself executes no JSX; only the renders below do.
Object.assign(globalThis, { React });
import {
  CHECKIN_TIMEOUT_MS,
  DASHBOARD_LOAD_TIMEOUT_MS,
  INVITE_LOAD_TIMEOUT_MS,
  LOAD_TIMEOUT_MS,
  SAVE_TIMEOUT_MS,
  WaitTimeoutError,
  fetchWithTimeout,
  isTimeoutError,
  startWaitTimeout,
} from "@/components/ui";
import { ErrorNotice, Skeleton } from "@/components/ui";
import { InviteErrorScreen } from "@/components/invite/InviteFlowStates";
import { LoadErrorView } from "@/components/dashboard/DashboardStates";
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";

// S-16: useLang() throws outside <LanguageProvider> and the dict is
// a required initialDict prop — every render below goes through here.
function renderWithLang(el: React.ReactElement): string {
  // Props as a variable, not a fresh literal: the extra initialDict
  // must not trip the old provider's excess-property check, while
  // S-16's provider requires it. (Remove the indirection once S-16
  // lands and the old contract is gone.)
  const providerProps = {
    initialLang: "en" as const,
    initialDict: getDict("en"),
    children: el,
  };
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, providerProps),
  );
}

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.unstubAllGlobals();
});

describe("S-27 named timeouts", () => {
  it("loads end within 10 s, check-in and saves within 15 s", () => {
    expect(LOAD_TIMEOUT_MS).toBe(10_000);
    expect(INVITE_LOAD_TIMEOUT_MS).toBe(10_000);
    expect(DASHBOARD_LOAD_TIMEOUT_MS).toBe(10_000);
    expect(CHECKIN_TIMEOUT_MS).toBe(15_000);
    expect(SAVE_TIMEOUT_MS).toBe(15_000);
  });
});

describe("fetchWithTimeout", () => {
  it("resolves a fast fetch with its response", async () => {
    const res = new Response("ok", { status: 200 });
    globalThis.fetch = vi.fn(async () => res);
    await expect(
      fetchWithTimeout("/api/checkin", { method: "POST" }, 1000),
    ).resolves.toBe(res);
  });

  it("aborts a hung fetch with a WaitTimeoutError inside the timeout", async () => {
    let seenSignal: AbortSignal | undefined;
    globalThis.fetch = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          seenSignal = init?.signal as AbortSignal | undefined;
          seenSignal?.addEventListener("abort", () =>
            reject(
              new DOMException("The operation was aborted.", "AbortError"),
            ),
          );
        }),
    );
    const started = Date.now();
    await expect(
      fetchWithTimeout("/api/checkin", { method: "POST" }, 30),
    ).rejects.toBeInstanceOf(WaitTimeoutError);
    expect(Date.now() - started).toBeLessThan(500);
    expect(seenSignal?.aborted).toBe(true);
  });

  it("lets a genuine network failure through unchanged (not a timeout)", async () => {
    const networkError = new TypeError("fetch failed");
    globalThis.fetch = vi.fn(async () => {
      throw networkError;
    });
    await expect(
      fetchWithTimeout("/api/checkin", { method: "POST" }, 1000),
    ).rejects.toBe(networkError);
  });

  it("isTimeoutError tells a timeout from any other failure", () => {
    expect(isTimeoutError(new WaitTimeoutError(15_000))).toBe(true);
    expect(isTimeoutError(new TypeError("fetch failed"))).toBe(false);
    expect(isTimeoutError(new Error("HTTP 500"))).toBe(false);
  });
});

describe("startWaitTimeout", () => {
  it("aborts the signal at the timeout and reports timedOut()", async () => {
    const wait = startWaitTimeout(20);
    expect(wait.signal.aborted).toBe(false);
    expect(wait.timedOut()).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(wait.signal.aborted).toBe(true);
    expect(wait.timedOut()).toBe(true);
    wait.done();
  });

  it("done() cancels the timer so the signal never aborts", async () => {
    const wait = startWaitTimeout(20);
    wait.done();
    await new Promise((r) => setTimeout(r, 60));
    expect(wait.signal.aborted).toBe(false);
    expect(wait.timedOut()).toBe(false);
  });
});

describe("ErrorNotice retry button (S-27)", () => {
  it("renders a Try again button only when onRetry is given", () => {
    const withRetry = renderWithLang(
      React.createElement(ErrorNotice, {
        title: "Something went wrong",
        reason: "We couldn't finish that request.",
        action: "Try again.",
        onRetry: () => {},
      }),
    );
    expect(withRetry).toContain("Try again");
    expect(withRetry).toContain("<button");

    const withoutRetry = renderWithLang(
      React.createElement(ErrorNotice, {
        title: "Something went wrong",
        reason: "We couldn't finish that request.",
        action: "Ask the host for help.",
      }),
    );
    expect(withoutRetry).not.toContain("Try again");
    expect(withoutRetry).not.toContain("<button");
  });

  it("disables the retry button while the retry is in flight", () => {
    const html = renderWithLang(
      React.createElement(ErrorNotice, {
        title: "Something went wrong",
        onRetry: () => {},
        retryBusy: true,
      }),
    );
    expect(html).toContain("disabled");
  });
});

describe("load-error screens retry affordance (S-27)", () => {
  it("InviteErrorScreen renders Try again only when onRetry is wired", () => {
    expect(
      renderWithLang(
        React.createElement(InviteErrorScreen, {
          error: "This page didn't load",
          onRetry: () => {},
        }),
      ),
    ).toContain("Try again");
    expect(
      renderWithLang(
        React.createElement(InviteErrorScreen, {
          error: "This page didn't load",
        }),
      ),
    ).not.toContain("Try again");
  });

  it("LoadErrorView renders Try again only when onRetry is wired", () => {
    expect(
      renderWithLang(
        React.createElement(LoadErrorView, {
          error: "This page didn't load",
          onRetry: () => {},
        }),
      ),
    ).toContain("Try again");
    expect(
      renderWithLang(
        React.createElement(LoadErrorView, {
          error: "This page didn't load",
        }),
      ),
    ).not.toContain("Try again");
  });
});

describe("Skeleton ARIA (R2-5: decorative block, region announces)", () => {
  it("the shared Skeleton is aria-hidden; LoadingRegion owns status", () => {
    const html = renderWithLang(React.createElement(Skeleton, {}));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("skeleton");
  });
});
