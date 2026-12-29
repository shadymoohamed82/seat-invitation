/**
 * Recovery 7 Lane B — agent rehearsal defects (EN/AR 390, scratch):
 *
 * 1. Seat picking: seat hit targets are 16px at 390 (spacing-capped
 *    so a tap cannot pick the wrong seat); tap-a-table-to-zoom is
 *    the reachable >=24px path, but the guest hint never mentioned
 *    it — copy said only "tap a gold seat". The hint now teaches
 *    zoom first, in both languages.
 * 2. Organizer room: account-owned events refuse the legacy secret
 *    exchange by design (403, retired authority), yet the client
 *    kept the secret in sessionStorage and re-fired the doomed
 *    exchange on every page load, burning the 5/min authEvent
 *    budget. A 403 exchange refusal now drops the tab secret —
 *    account session (or the private gate) is the truth from then.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

describe("1. seat hint teaches tap-a-table zoom (16px targets)", () => {
  it("EN hint names the table zoom before the seat tap", () => {
    expect(en.mapHint.toLowerCase()).toContain("table");
    expect(en.mapHint.toLowerCase()).toContain("zoom");
    expect(en.mapHint.toLowerCase()).toContain("gold seat");
  });
  it("AR hint names the table zoom before the seat tap", () => {
    expect(ar.mapHint).toContain("طاولة");
    expect(ar.mapHint).toContain("تقريب");
    expect(ar.mapHint).toContain("مقعد ذهبي");
  });
});

describe("2. refused host exchange drops the retired secret", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("403: secret cleared, exchange never re-fires, no ?host= appended", async () => {
    vi.resetModules();
    const store = new Map<string, string>();
    const location = {
      search: "?host=retired-secret",
      href: "http://localhost/events/x?host=retired-secret",
    };
    vi.stubGlobal("window", {
      location,
      history: {
        state: null,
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
    const fetchMock = vi.fn(async () => ({ ok: false, status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = await import("@/lib/host-client");
    client.getHostSecret("event-9");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(client.getHostSecret("event-9")).toBeNull(),
    );
    expect(client.withHost("/api/events/event-9/guests", "event-9")).not.toContain(
      "host=",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
