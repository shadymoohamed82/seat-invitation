/**
 * Vercel Web Analytics URL hygiene (2026-12-12) — page URLs on this
 * platform carry credentials: the guest token lives in the path
 * (/invite/<token>) and the host secret in the query
 * (/events/<id>?host=<secret>). Neither may ever reach analytics.
 *
 * The rule is total, not a denylist of parameter names: the reported
 * URL is rebuilt from origin + redacted pathname only. Query string
 * and hash are dropped entirely, and every dynamic path segment
 * (guest token, event id) is replaced by its route placeholder, so
 * analytics aggregates per route and holds no credential, no event
 * id, and no guest-identifying value.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { redactAnalyticsUrl } from "@/lib/shared/analytics-url";

const ORIGIN = "https://seat-invitation.vercel.app";

describe("redactAnalyticsUrl", () => {
  it("strips the guest token from the invitation path", () => {
    expect(redactAnalyticsUrl(`${ORIGIN}/invite/abc123secrettoken`)).toBe(
      `${ORIGIN}/invite/[token]`,
    );
  });

  it("strips the host secret query from event pages", () => {
    expect(
      redactAnalyticsUrl(`${ORIGIN}/events/83581d90?host=topsecretvalue`),
    ).toBe(`${ORIGIN}/events/[id]`);
    expect(
      redactAnalyticsUrl(
        `${ORIGIN}/events/83581d90/settings?host=topsecretvalue`,
      ),
    ).toBe(`${ORIGIN}/events/[id]/settings`);
  });

  it("redacts the general-link event id", () => {
    expect(redactAnalyticsUrl(`${ORIGIN}/invite/general/83581d90`)).toBe(
      `${ORIGIN}/invite/general/[eventId]`,
    );
  });

  it("drops every query parameter and hash, whatever its name", () => {
    expect(
      redactAnalyticsUrl(`${ORIGIN}/door?event=83581d90&pin=1234#x`),
    ).toBe(`${ORIGIN}/door`);
    expect(redactAnalyticsUrl(`${ORIGIN}/checkin?event=83581d90`)).toBe(
      `${ORIGIN}/checkin`,
    );
  });

  it("keeps plain routes untouched", () => {
    expect(redactAnalyticsUrl(`${ORIGIN}/`)).toBe(`${ORIGIN}/`);
    expect(redactAnalyticsUrl(`${ORIGIN}/events/new`)).toBe(
      `${ORIGIN}/events/new`,
    );
    expect(redactAnalyticsUrl(`${ORIGIN}/home/profile`)).toBe(
      `${ORIGIN}/home/profile`,
    );
  });

  it("never lets a secret-shaped value survive anywhere in the output", () => {
    const secret = "s3cr3t-value-that-must-not-leak";
    for (const url of [
      `${ORIGIN}/invite/${secret}`,
      `${ORIGIN}/events/evt?host=${secret}`,
      `${ORIGIN}/events/${secret}/guests?host=${secret}`,
      `${ORIGIN}/?anything=${secret}`,
    ]) {
      expect(redactAnalyticsUrl(url)).not.toContain(secret);
    }
  });

  it("fails closed on unparseable input", () => {
    expect(redactAnalyticsUrl("not a url")).toBeNull();
    expect(redactAnalyticsUrl("")).toBeNull();
  });
});

/**
 * ATLAS W2-12 — route-template-only proof. The output path must be
 * one of the app's route templates (or the single "/[other]"
 * bucket): no input segment may survive verbatim unless it is a
 * known static route word in its exact position. Anything else —
 * encoded prefixes, case tricks, matrix parameters, extra
 * segments, unknown routes — collapses to "/[other]" so a
 * credential can never ride along in a non-canonical URL shape.
 */
const TEMPLATES = [
  "/",
  "/checkin",
  "/door",
  "/home",
  "/home/profile",
  "/events/new",
  "/events/[id]",
  "/events/[id]/duplicate",
  "/events/[id]/guests",
  "/events/[id]/settings",
  "/invite/[token]",
  "/invite/general/[eventId]",
  "/[other]",
];

describe("redactAnalyticsUrl — adversarial (W2-12)", () => {
  const secret = "SECRETVALUE123";

  it("collapses encoded/case/unicode prefix tricks to /[other]", () => {
    for (const path of [
      `/%69nvite/${secret}`, // percent-encoded "i"
      `/invite%2f${secret}`, // encoded slash inside one segment
      `/INVITE/${secret}`,
      `/Invite/${secret}`,
      `/invite;/${secret}`, // matrix parameter on the prefix
      `/door;pin=${secret}`,
      `/ｉｎｖｉｔｅ/${secret}`, // fullwidth homograph prefix
      `/events%2f${secret}`,
      `/%65vents/${secret}/settings`,
    ]) {
      const out = redactAnalyticsUrl(`${ORIGIN}${path}`);
      expect(out, path).toBe(`${ORIGIN}/[other]`);
      expect(out).not.toContain(secret);
    }
  });

  it("collapses extra and unknown segments to /[other]", () => {
    for (const path of [
      `/${secret}`,
      `/home/${secret}`,
      `/events/new/${secret}`,
      `/events/${secret}/guests/${secret}`,
      `/events/${secret}/unknown`,
      `/invite/${secret}/extra`,
      `/invite/general/${secret}/extra`,
      `/invite/general`, // no such page; "general" alone is a token shape
      `/settings/${secret}`,
    ]) {
      const out = redactAnalyticsUrl(`${ORIGIN}${path}`);
      expect(out, path).not.toContain(secret);
      expect(TEMPLATES).toContain(out?.slice(ORIGIN.length));
    }
    expect(redactAnalyticsUrl(`${ORIGIN}/invite/general`)).toBe(
      `${ORIGIN}/invite/[token]`,
    );
  });

  it("no credential survives in any position of any route shape", () => {
    const shapes = [
      `/invite/${secret}`,
      `/invite/general/${secret}`,
      `/events/${secret}`,
      `/events/${secret}/guests`,
      `/events/${secret}/settings`,
      `/events/${secret}/duplicate`,
      `/door?event=${secret}&pin=${secret}`,
      `/checkin?event=${secret}&pin=${secret}`,
      `/events/new?host=${secret}`,
      `/home?host=${secret}#${secret}`,
      `/?host=${secret}`,
      `/invite/${secret}?host=${secret}#${secret}`,
      // encoded forms of the secret itself
      `/invite/${encodeURIComponent(secret)}`,
      `/events/${secret}%3fhost%3d${secret}`,
      `/invite/%2e%2e/invite/${secret}`,
      `/invite//${secret}`,
    ];
    for (const path of shapes) {
      const out = redactAnalyticsUrl(`${ORIGIN}${path}`);
      expect(out, path).not.toBeNull();
      expect(out, path).not.toContain(secret);
      expect(TEMPLATES, path).toContain(out?.slice(ORIGIN.length));
    }
  });

  it("drops userinfo and fails closed on non-http schemes", () => {
    expect(
      redactAnalyticsUrl(`https://user:${secret}@seat-invitation.vercel.app/invite/x`),
    ).toBe(`${ORIGIN}/invite/[token]`);
    expect(redactAnalyticsUrl(`javascript:alert(${secret})`)).toBeNull();
    expect(redactAnalyticsUrl(`data:text/html,${secret}`)).toBeNull();
  });

  it("every page route in src/app maps to its own template", () => {
    // Drift guard: a new page route must be added to the allowlist
    // deliberately, or this test fails instead of the new route
    // silently reporting as /[other] (or worse, leaking a segment).
    const appDir = join(process.cwd(), "src/app");
    const found: string[] = [];
    const walk = (dir: string, prefix: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (entry.name === "api") continue;
          walk(join(dir, entry.name), `${prefix}/${entry.name}`);
        } else if (entry.name === "page.tsx") {
          found.push(prefix || "/");
        }
      }
    };
    walk(appDir, "");
    expect(found.length).toBeGreaterThan(0);
    for (const route of found) {
      // Fill dynamic segments with the secret: output must be the
      // template itself, secret-free.
      const filled = route.replace(/\[[^\]]+\]/g, secret);
      const out = redactAnalyticsUrl(`${ORIGIN}${filled}`);
      expect(out, route).toBe(`${ORIGIN}${route === "/" ? "/" : route}`);
      expect(out).not.toContain(secret);
    }
  });

  it("analytics has exactly one door: SiteAnalytics, no custom events", () => {
    const srcDir = join(process.cwd(), "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = readFileSync(full, "utf8");
          if (
            text.includes("@vercel/analytics") &&
            !full.endsWith("components/SiteAnalytics.tsx")
          ) {
            offenders.push(full);
          }
          if (/\btrack\s*\(/.test(text) && text.includes("analytics")) {
            offenders.push(`${full} (track call)`);
          }
        }
      }
    };
    walk(srcDir);
    expect(offenders).toEqual([]);
    const wrapper = readFileSync(
      join(srcDir, "components/SiteAnalytics.tsx"),
      "utf8",
    );
    expect(wrapper).toContain("beforeSend");
    expect(wrapper).toContain("redactAnalyticsUrl");
  });

  it("referrer cannot carry a credential either (no-referrer header)", () => {
    // beforeSend only rewrites the page URL; the referrer leg is
    // closed by the global Referrer-Policy in next.config.ts.
    const config = readFileSync(join(process.cwd(), "next.config.ts"), "utf8");
    expect(config).toContain('source: "/:path*"');
    expect(config).toContain('"Referrer-Policy", value: "no-referrer"');
  });
});
