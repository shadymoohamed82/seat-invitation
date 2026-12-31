/**
 * ci318-b — three screens defects from the agentic7 comprehensive
 * run (docs/comprehensive-testing.md), fixed at their roots:
 *
 * 1. Wedding-sample CSP nonce refusing its own chunks: with SSR
 *    on, next/dynamic server-renders nonce-less
 *    <link rel="preload" as="script"> for the ceremony chunks
 *    (Next's PreloadChunks never passes a nonce), and
 *    script-src 'nonce-…' 'strict-dynamic' refuses them. The
 *    sample ceremonies now load client-only (ssr:false, arch
 *    skeleton) — no preload is emitted, webpack's trusted-script
 *    insertion is allowed by strict-dynamic, and the policy in
 *    csp.ts is NOT weakened (pinned in csp-nonce.test.ts).
 * 2. /home calling /api/auth/better/status → 404 while the flag
 *    is off: the server now passes the flag down; flag-off the
 *    buttons never probe. The route still 404s direct probes
 *    (auth-better.test.ts).
 * 3. Dashboard/guests/settings host-exchange 400 then 429: the
 *    client exchanged the DEMO secret (400 by design — the demo
 *    needs no link) and, on refusal, deleted its once-marker so
 *    every getHostSecret call re-fired the doomed exchange until
 *    the 5/min authEvent budget 429'd. Demo never exchanges now;
 *    an HTTP refusal is not retried within the page load; only a
 *    network failure may retry. Rate limits untouched.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

describe("1. sample ceremonies emit no nonce-less script preload", () => {
  const preview = read("src/components/templates/SamplePreview.tsx");

  it("both ceremony chunks load client-only with a skeleton", () => {
    expect(preview).toContain(
      'import("@/components/invite/WeddingSampleCeremony")',
    );
    expect(preview).toContain(
      'import("@/components/invite/OccasionSampleCeremony")',
    );
    // Both ceremony dynamic() calls + the real seat-step chunk
    // (SeatMap + demo layout behind its own boundary, bundle budget)
    // (2026-12-21 sample coherence) load client-only, skeleton first.
    expect(preview.match(/ssr: false, loading: CeremonyLoading/g)).toHaveLength(5); // Coherence36: + masthead + ticket, same client-only law
    expect(preview).toContain('import("@/components/templates/SampleSeatStep")');
    expect(preview).toContain("rounded-t-[999px]");
  });

  it("the CSP itself is not weakened to make the error go away", () => {
    const csp = read("src/lib/shared/csp.ts");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
  });
});

describe("2. flag-off /home never probes the social status endpoint", () => {
  it("buttons default disabled and guard the probe on the prop", () => {
    const buttons = read("src/components/SocialSignInButtons.tsx");
    expect(buttons).toContain("enabled = false");
    expect(buttons).toContain("if (!enabled) return;");
    // The probe itself survives for the flag-on product.
    expect(buttons).toContain('fetch("/api/auth/better/status")');
  });

  it("both sign-in surfaces pass the server-read flag", () => {
    for (const page of ["src/app/home/page.tsx", "src/app/home/profile/page.tsx"]) {
      const src = read(page);
      expect(src).toContain("authBetterEnabled()");
      expect(src).toContain("socialSignInEnabled={authBetterEnabled()}");
    }
    const form = read("src/app/home/HomeSignInForm.tsx");
    expect(form).toContain("socialSignInEnabled = false");
    expect(form).toContain("<SocialSignInButtons enabled={socialSignInEnabled} />");
  });
});

describe("3. host-exchange: demo never asks, refusals never storm", () => {
  const DEMO = "demo-meridian-labs-annual-dinner";
  let fetchMock: ReturnType<typeof vi.fn>;

  async function loadClient(secretInUrl: string | null) {
    vi.resetModules();
    const store = new Map<string, string>();
    const href = secretInUrl
      ? `http://localhost/events/x?host=${secretInUrl}`
      : "http://localhost/events/x";
    const location = {
      search: secretInUrl ? `?host=${secretInUrl}` : "",
      href,
    };
    vi.stubGlobal("window", {
      location,
      history: {
        state: null,
        // Mirror the browser: scrubHostSecretFromUrl's replaceState
        // really removes ?host= from the address bar.
        replaceState: (_s: unknown, _t: string, url: string) => {
          location.href = url;
          location.search = new URL(url).search;
        },
      },
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
    vi.stubGlobal("fetch", fetchMock);
    return import("@/lib/host-client");
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("demo: secret is kept for demo calls, exchange never fires", async () => {
    fetchMock = vi.fn(async () => ({ ok: false, status: 400 }));
    const client = await loadClient("demo-secret");
    expect(client.getHostSecret(DEMO)).toBe("demo-secret");
    expect(client.getHostSecret(DEMO)).toBe("demo-secret");
    expect(client.withHost("/api/events/x", DEMO)).toContain("host=demo-secret");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("real event, refused exchange: one attempt per page load", async () => {
    fetchMock = vi.fn(async () => ({ ok: false, status: 403 }));
    const client = await loadClient("wrong-secret");
    expect(client.getHostSecret("event-1")).toBe("wrong-secret");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    // Every later component asking must not re-fire the exchange.
    client.getHostSecret("event-1");
    client.getHostSecret("event-1");
    client.withHost("/api/events/event-1/guests", "event-1");
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/events/event-1/host-exchange",
    );
  });

  it("network failure may retry; success clears the stored secret", async () => {
    fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      // Real host-exchange success body: { role, expiresAt }.
      // A malformed 200 must keep the secret (sweep guard).
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ role: "host", expiresAt: "2027-01-01T00:00:00Z" }) });
    const client = await loadClient("real-secret");
    client.getHostSecret("event-2");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    // Marker cleared by the network failure: next ask retries.
    await vi.waitFor(() => {
      client.getHostSecret("event-2");
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    await vi.waitFor(() =>
      expect(client.getHostSecret("event-2")).toBeNull(),
    );
  });

  it("rate limits are untouched (authEvent stays 5/min fail-closed)", () => {
    const limits = read("src/lib/rate-limit.ts");
    expect(limits).toContain(
      "authEvent: { limit: 5, windowMs: 60_000, failClosed: true }",
    );
    const route = read("src/app/api/events/[id]/host-exchange/route.ts");
    expect(route).toContain('enforceRateLimit(req, "authEvent"');
    expect(route).toContain("isDemoEvent(id)");
  });
});
