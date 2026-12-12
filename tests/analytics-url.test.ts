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
