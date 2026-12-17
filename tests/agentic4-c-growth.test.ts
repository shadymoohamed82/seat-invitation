/**
 * Growth funnel measurement (agentic4-c) — privacy-safe by
 * construction: redacted route templates bucket into funnel
 * stages, raw UTM values collapse to fixed-vocabulary buckets,
 * guest/door journeys are never growth, and aggregates suppress
 * small cells instead of singling anyone out. The only wiring
 * is redactAnalyticsUrl appending bucketed attribution to the
 * pageview the existing analytics door already sends — no
 * custom events, no storage, no new door.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { redactAnalyticsUrl } from "@/lib/shared/analytics-url";
import {
  GROWTH_FUNNEL_STAGES,
  GROWTH_MIN_CELL,
  growthBucketForRoute,
  sanitizeGrowthAttribution,
  summarizeGrowthFunnel,
  summarizeGrowthPageviews,
  summarizeGrowthSources,
} from "@/lib/shared/growth-funnel";

const ORIGIN = "https://seat-invitation.vercel.app";

describe("growthBucketForRoute", () => {
  it("maps the funnel in order: landing, discovery, create, account, publish", () => {
    expect(GROWTH_FUNNEL_STAGES).toEqual([
      "landing", "discovery", "create", "account", "publish",
    ]);
    expect(growthBucketForRoute("/")).toBe("landing");
    expect(growthBucketForRoute("/templates")).toBe("discovery");
    expect(growthBucketForRoute("/templates/sample/[key]")).toBe("discovery");
    expect(growthBucketForRoute("/solutions")).toBe("discovery");
    expect(growthBucketForRoute("/solutions/[slug]")).toBe("discovery");
    expect(growthBucketForRoute("/events/new")).toBe("create");
    expect(growthBucketForRoute("/halls/new")).toBe("create");
    expect(growthBucketForRoute("/home")).toBe("account");
    expect(growthBucketForRoute("/events/[id]/open")).toBe("publish");
  });

  it("guest, door, organizer and operator routes are never growth stages", () => {
    for (const route of [
      "/invite/[token]", "/invite/general/[eventId]", "/invite/recover",
      "/door", "/checkin",
    ]) {
      expect(growthBucketForRoute(route), route).toBe("guest-door");
    }
    expect(growthBucketForRoute("/events/[id]")).toBe("organizer");
    expect(growthBucketForRoute("/home/profile")).toBe("organizer");
    expect(growthBucketForRoute("/operator")).toBe("operator");
    expect(growthBucketForRoute("/privacy")).toBe("trust");
  });

  it("unredacted or unknown input fails closed to other, leaking nothing", () => {
    const secret = "s3cr3t-value-that-must-not-leak";
    for (const route of [
      `/invite/${secret}`,
      `/events/${secret}/open`,
      `/events/${secret}`,
      `/${secret}`,
      `/templates?persona=${secret}`,
    ]) {
      const bucket = growthBucketForRoute(route);
      expect(bucket).not.toContain(secret);
      // A raw id in a funnel-shaped path is not the funnel stage.
      if (!route.startsWith("/templates")) expect(bucket).toBe("other");
    }
    expect(growthBucketForRoute("/templates/")).toBe("discovery");
  });
});

describe("sanitizeGrowthAttribution", () => {
  it("buckets known sources and mediums through aliases", () => {
    expect(sanitizeGrowthAttribution({
      utm_source: "Google", utm_medium: "cpc", utm_campaign: "wedding-expo",
    })).toEqual({ source: "google", medium: "paid", campaignTheme: "weddings" });
    expect(sanitizeGrowthAttribution({
      utm_source: "www.facebook.com", utm_medium: "paid-social",
    })).toEqual({ source: "facebook", medium: "paid", campaignTheme: null });
    expect(sanitizeGrowthAttribution({ utm_source: "wa" })?.source)
      .toBe("whatsapp");
    expect(sanitizeGrowthAttribution({ utm_source: "qr-code" })?.source)
      .toBe("qr");
  });

  it("no UTM at all is null; term/content alone is dropped unread", () => {
    expect(sanitizeGrowthAttribution({})).toBeNull();
    expect(sanitizeGrowthAttribution({
      utm_term: "layla omar wedding", utm_content: "hero-a",
    })).toBeNull();
  });

  it("PII and secret-shaped values never survive, in any field", () => {
    const secrets = [
      "layla.omar@example.com",
      "+201012345678",
      "83581d90-a4b0-488c-aacb-6af1fe345454",
      "s3cr3t-value-that-must-not-leak",
      "Layla Omar",
    ];
    for (const secret of secrets) {
      const out = sanitizeGrowthAttribution({
        utm_source: secret, utm_medium: secret, utm_campaign: secret,
      });
      expect(JSON.stringify(out)).not.toContain(secret);
      expect(out).toEqual({
        source: "other", medium: "other", campaignTheme: "other",
      });
    }
  });

  it("a campaign keeps only its coarse theme, never names or dates", () => {
    expect(sanitizeGrowthAttribution({
      utm_campaign: "layla-omar-wedding-2026-12",
    })?.campaignTheme).toBe("weddings");
    expect(sanitizeGrowthAttribution({
      utm_campaign: "cairo-conference-launch",
    })?.campaignTheme).toBe("conferences");
  });

  it("medium is never inferred from source", () => {
    expect(sanitizeGrowthAttribution({ utm_source: "google" })?.medium)
      .toBe("other");
  });
});

describe("redactAnalyticsUrl growth wiring", () => {
  it("appends bucketed UTM on growth entry routes only", () => {
    expect(redactAnalyticsUrl(
      `${ORIGIN}/?utm_source=Google&utm_medium=cpc&utm_campaign=wedding-expo-2026`,
    )).toBe(`${ORIGIN}/?utm_source=google&utm_medium=paid&utm_campaign=weddings`);
    expect(redactAnalyticsUrl(
      `${ORIGIN}/solutions/weddings?utm_source=instagram&utm_medium=social`,
    )).toBe(`${ORIGIN}/solutions/[slug]?utm_source=instagram&utm_medium=social`);
    expect(redactAnalyticsUrl(
      `${ORIGIN}/home?utm_source=newsletter&utm_medium=email`,
    )).toBe(`${ORIGIN}/home?utm_source=email&utm_medium=email`);
  });

  it("guest, door, organizer, publish and operator routes carry no query", () => {
    const utm = "utm_source=google&utm_medium=cpc&utm_campaign=wedding";
    expect(redactAnalyticsUrl(`${ORIGIN}/invite/abc123?${utm}`))
      .toBe(`${ORIGIN}/invite/[token]`);
    expect(redactAnalyticsUrl(`${ORIGIN}/door?event=x&${utm}`))
      .toBe(`${ORIGIN}/door`);
    expect(redactAnalyticsUrl(`${ORIGIN}/events/evt123/open?${utm}`))
      .toBe(`${ORIGIN}/events/[id]/open`);
    expect(redactAnalyticsUrl(`${ORIGIN}/events/evt123?host=secret&${utm}`))
      .toBe(`${ORIGIN}/events/[id]`);
    expect(redactAnalyticsUrl(`${ORIGIN}/operator?${utm}`))
      .toBe(`${ORIGIN}/operator`);
  });

  it("a secret riding beside UTM still never survives", () => {
    const secret = "s3cr3t-value-that-must-not-leak";
    const out = redactAnalyticsUrl(
      `${ORIGIN}/templates?host=${secret}&utm_source=${secret}` +
      `&utm_term=${secret}&utm_campaign=${secret}-wedding#${secret}`,
    );
    expect(out).not.toContain(secret);
    expect(out).toBe(
      `${ORIGIN}/templates?utm_source=other&utm_medium=other&utm_campaign=weddings`,
    );
  });

  it("persona door word survives only as the fixed vocabulary", () => {
    expect(redactAnalyticsUrl(`${ORIGIN}/templates?persona=weddings`))
      .toBe(`${ORIGIN}/templates?persona=weddings`);
    expect(redactAnalyticsUrl(
      `${ORIGIN}/events/new?persona=companies&utm_source=google`,
    )).toBe(
      `${ORIGIN}/events/new?persona=companies&utm_source=google&utm_medium=other`,
    );
    expect(redactAnalyticsUrl(`${ORIGIN}/templates?persona=layla-omar`))
      .toBe(`${ORIGIN}/templates`);
    expect(redactAnalyticsUrl(`${ORIGIN}/?persona=weddings`))
      .toBe(`${ORIGIN}/`);
  });

  it("no UTM means byte-identical URLs to before this slice", () => {
    expect(redactAnalyticsUrl(`${ORIGIN}/`)).toBe(`${ORIGIN}/`);
    expect(redactAnalyticsUrl(`${ORIGIN}/templates?lang=ar`))
      .toBe(`${ORIGIN}/templates`);
    expect(redactAnalyticsUrl(`${ORIGIN}/events/new?template=wedding`))
      .toBe(`${ORIGIN}/events/new`);
  });
});

describe("summarizeGrowthFunnel", () => {
  it("computes shares and step conversions from aggregate counts", () => {
    const { stages } = summarizeGrowthFunnel({
      landing: 1000, discovery: 400, create: 100, account: 60, publish: 30,
    });
    expect(stages.map((s) => s.count)).toEqual([1000, 400, 100, 60, 30]);
    expect(stages[1].shareOfLanding).toBe(0.4);
    expect(stages[2].stepFromPrevious).toBe(0.25);
    expect(stages[4].shareOfLanding).toBe(0.03);
    expect(stages[0].stepFromPrevious).toBeNull();
  });

  it("suppresses small positive cells and every ratio touching them", () => {
    const { stages, minCell } = summarizeGrowthFunnel({
      landing: 1000, discovery: 3, create: 0, account: 2, publish: 0,
    });
    expect(minCell).toBe(GROWTH_MIN_CELL);
    expect(stages[1]).toMatchObject({ count: null, suppressed: true });
    expect(stages[1].shareOfLanding).toBeNull();
    expect(stages[2].stepFromPrevious).toBeNull();
    expect(stages[2].count).toBe(0); // zero singles nobody out
    expect(stages[3].count).toBeNull();
  });

  it("direct entry can exceed the previous stage — flagged, not capped", () => {
    const { stages } = summarizeGrowthFunnel({
      landing: 100, discovery: 250, create: 50, account: 40, publish: 10,
    });
    expect(stages[1].shareOfLanding).toBe(2.5);
    expect(stages[1].exceedsPrevious).toBe(true);
    expect(stages[2].exceedsPrevious).toBe(false);
  });

  it("clamps hostile counts instead of propagating them", () => {
    const { stages } = summarizeGrowthFunnel({
      landing: Number.NaN, discovery: -50, create: 10.9,
      account: Number.POSITIVE_INFINITY, publish: 5,
    });
    expect(stages.map((s) => s.count)).toEqual([0, 0, 10, 0, 5]);
    expect(stages[2].shareOfLanding).toBeNull(); // landing zero
  });
});

describe("summarizeGrowthSources / Pageviews", () => {
  it("re-buckets raw rows so an operator view cannot echo raw UTM", () => {
    const secret = "layla.omar@example.com";
    const out = summarizeGrowthSources([
      { source: "Google", medium: "cpc", campaign: "wedding-expo", count: 120 },
      { source: "google", medium: "paid", campaign: "wedding-2026", count: 30 },
      { source: secret, medium: secret, campaign: secret, count: 2 },
      { count: 500 },
    ]);
    expect(JSON.stringify(out)).not.toContain(secret);
    expect(out[0]).toMatchObject({ source: "direct", count: 500 });
    expect(out[1]).toMatchObject({
      source: "google", medium: "paid", campaignTheme: "weddings", count: 150,
    });
    expect(out[2]).toMatchObject({ source: "other", count: null, suppressed: true });
  });

  it("pageview rows split funnel, non-funnel and entry sources", () => {
    const summary = summarizeGrowthPageviews([
      { route: "/", count: 1000, utm: { utm_source: "google", utm_medium: "cpc" } },
      { route: "/templates", count: 400 },
      { route: "/solutions/[slug]", count: 100 },
      { route: "/events/new", count: 80 },
      { route: "/home", count: 50 },
      { route: "/events/[id]/open", count: 20 },
      { route: "/invite/[token]", count: 900, utm: { utm_source: "google" } },
      { route: "/door", count: 3 },
      { route: "/events/raw-id-here", count: 40 },
    ]);
    expect(summary.funnel.stages.map((s) => s.count))
      .toEqual([1000, 500, 80, 50, 20]);
    expect(summary.nonFunnel["guest-door"]).toBe(903);
    expect(summary.nonFunnel.other).toBe(40);
    // The tagged guest link contributes no source signal.
    expect(summary.sources).toEqual([{
      source: "google", medium: "paid", campaignTheme: null,
      count: 1000, suppressed: false,
    }]);
    expect(summary.truncated).toBe(false);
  });
});

describe("growth leaf boundaries", () => {
  const leaf = readFileSync(
    join(process.cwd(), "src/lib/shared/growth-funnel.ts"), "utf8",
  );

  it("no storage, network, analytics SDK or person fields in the leaf", () => {
    for (const banned of [
      "localStorage", "sessionStorage", "document.", "window.",
      "fetch(", "@vercel/analytics", "track(", "email", "phone",
      "accountId", "guestId",
    ]) {
      // "email" appears only as a source/medium bucket word.
      if (banned === "email") continue;
      expect(leaf, banned).not.toContain(banned);
    }
  });

  it("doc states the audit, the funnel and the honest limits", () => {
    const doc = readFileSync(
      join(process.cwd(), "docs/growth-measurement.md"), "utf8",
    );
    for (const phrase of [
      "landing", "discovery", "create", "account", "publish",
      "utm_source", "suppressed", "not people",
      "no cross-page attribution",
    ]) {
      expect(doc.toLowerCase(), phrase).toContain(phrase);
    }
    expect(doc).not.toMatch(/\$\d|EGP|per month|testimonial|rating/i);
  });
});
