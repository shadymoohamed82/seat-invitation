/**
 * /home initial-load failure (Inventory40 lane B).
 *
 * SignedInHome awaited ~9 loaders bare: any throw (or a malformed
 * shape crashing mid-render, e.g. session.account on a shapeless
 * session) fell to the root error boundary and took the whole
 * page down — header, context, everything. Worse, a malformed
 * bundle must never read as "no occasions yet": the teaching
 * empty state is only for a load that honestly returned empty.
 *
 * The fix: every initial load goes through attemptHomeLoad with a
 * shape guard; failure renders the existing loadFailed* copy with
 * an in-place retry (same /home, view preserved) inside the home
 * shell. Server render holds no prior data, so there is nothing
 * stale to retain — retry is a fresh load of the same route.
 * Zero new dict keys: loadFailedTitle/Why/Next + tryAgain already
 * exist in both languages.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  attemptHomeLoad,
  homeBundleShapeOk,
  homeRetryHref,
  homeSessionShapeOk,
} from "@/app/home/home-load";
import { getDict } from "@/lib/i18n";

const emptyBundle = () => ({
  home: { upcoming: [], past: [], needs: [] },
  templates: [],
  profile: null,
  isOperator: false,
  halls: [],
  shared: [],
  drafts: [],
  venues: [],
  prepared: null,
});

describe("attemptHomeLoad", () => {
  it("a throwing loader is a failure, not a crash", async () => {
    const r = await attemptHomeLoad(
      async () => {
        throw new Error("db down");
      },
      homeBundleShapeOk,
    );
    expect(r).toEqual({ ok: false });
  });

  it("a malformed bundle is a failure, never a false empty", async () => {
    const malformed: unknown[] = [
      null,
      [],
      { ...emptyBundle(), home: { upcoming: [], past: [] } }, // needs missing
      {
        ...emptyBundle(),
        home: { upcoming: [{ name: "x", date: "2027-01-01" }], past: [], needs: [] },
      }, // event without id
      { ...emptyBundle(), templates: null },
      { ...emptyBundle(), halls: undefined },
      { ...emptyBundle(), shared: [{}] },
      { ...emptyBundle(), drafts: [{ createdAt: "2027-01-01" }] }, // no eventId
      { ...emptyBundle(), venues: [{ name: "hall" }] }, // no id
      { ...emptyBundle(), profile: "organizer" },
      { ...emptyBundle(), isOperator: "yes" },
      {
        ...emptyBundle(),
        prepared: { waitingApproval: "1", openInbox: 0, agentApprovals: 0 },
      },
    ];
    for (const bad of malformed) {
      expect(homeBundleShapeOk(bad)).toBe(false);
      const r = await attemptHomeLoad(async () => bad, homeBundleShapeOk);
      expect(r).toEqual({ ok: false });
    }
  });

  it("an honestly empty bundle still loads (empty state stays reachable)", async () => {
    const r = await attemptHomeLoad(async () => emptyBundle(), homeBundleShapeOk);
    expect(r.ok).toBe(true);
  });

  it("a populated bundle loads", async () => {
    const bundle = {
      ...emptyBundle(),
      home: {
        upcoming: [{ id: "e1", name: "Wedding", date: "2027-06-01" }],
        past: [],
        needs: [{ kind: "deadline", eventId: "e1", eventName: "Wedding" }],
      },
      templates: [{ id: "t1" }],
      profile: { organizationName: "Org" },
      halls: [{ id: "h1" }],
      shared: [{ id: "e2", name: "Shared", date: "2027-07-01" }],
      drafts: [{ eventId: "e1", createdAt: "2027-01-01" }],
      venues: [{ id: "v1" }],
      prepared: { waitingApproval: 1, openInbox: 2, agentApprovals: 0 },
    };
    const r = await attemptHomeLoad(async () => bundle, homeBundleShapeOk);
    expect(r).toEqual({ ok: true, data: bundle });
  });
});

describe("homeSessionShapeOk", () => {
  it("null (signed out) and a real session pass; shapeless fails", () => {
    expect(homeSessionShapeOk(null)).toBe(true);
    expect(homeSessionShapeOk({ account: { id: "a1" } })).toBe(true);
    expect(homeSessionShapeOk({})).toBe(false);
    expect(homeSessionShapeOk({ account: {} })).toBe(false);
    expect(homeSessionShapeOk("a1")).toBe(false);
    expect(homeSessionShapeOk(undefined)).toBe(false);
  });
});

describe("homeRetryHref", () => {
  it("retries in place, preserving only a known view", () => {
    expect(homeRetryHref(undefined)).toBe("/home");
    expect(homeRetryHref("business")).toBe("/home?view=business");
    expect(homeRetryHref("personal")).toBe("/home?view=personal");
    expect(homeRetryHref("https://evil.example")).toBe("/home");
    expect(homeRetryHref("business&next=/operator")).toBe("/home");
  });
});

describe("/home page wiring", () => {
  const page = readFileSync("src/app/home/page.tsx", "utf8");

  it("session + signed-in loads go through the guard, failure renders in place", () => {
    expect(page).toContain("attemptHomeLoad");
    expect(page).toContain("homeSessionShapeOk");
    expect(page).toContain("homeBundleShapeOk");
    expect(page).toContain('role="alert"');
    expect(page).toContain("dict.loadFailedTitle");
    expect(page).toContain("dict.loadFailedWhy");
    expect(page).toContain("dict.loadFailedNext");
    expect(page).toContain("dict.tryAgain");
    expect(page).toContain("homeRetryHref");
    // The failure state is decided before any empty-state copy can
    // render: a failed load never reaches TeachingEmptyState.
    expect(page.indexOf("if (!load.ok)")).toBeGreaterThan(-1);
    expect(page.indexOf("if (!load.ok)")).toBeLessThan(
      page.indexOf("<TeachingEmptyState"),
    );
  });

  it("reuses existing dict keys, language-pure in EN and AR", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    for (const key of ["loadFailedTitle", "loadFailedWhy", "loadFailedNext", "tryAgain"] as const) {
      expect(en[key]).toBeTruthy();
      expect(ar[key]).toBeTruthy();
      expect(en[key]).not.toMatch(/[؀-ۿ]/);
      expect(ar[key]).toMatch(/[؀-ۿ]/);
    }
  });
});
