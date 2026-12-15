/**
 * Slice A (market-gaps2) — Sentry hook behaviour.
 * OFF by default, no DSN committed, PII/secrets scrubbed before send,
 * never throws into the request path.
 */
import { describe, expect, it, vi } from "vitest";
import {
  buildSentryEnvelope,
  parseSentryDsn,
  reportToSentry,
  scrubForSentry,
} from "@/lib/sentry";

const DSN = "https://abc123@o42.ingest.de.sentry.io/4501";
const TOKEN43 = "A".repeat(43);

describe("parseSentryDsn", () => {
  it("accepts a well-formed Sentry DSN and derives the envelope URL", () => {
    const p = parseSentryDsn(DSN);
    expect(p?.envelopeUrl).toBe("https://o42.ingest.de.sentry.io/api/4501/envelope/");
    expect(p?.publicKey).toBe("abc123");
  });
  it("rejects unset, malformed, http and non-Sentry hosts (SSRF guard)", () => {
    expect(parseSentryDsn(undefined)).toBeNull();
    expect(parseSentryDsn("")).toBeNull();
    expect(parseSentryDsn("not a url")).toBeNull();
    expect(parseSentryDsn("http://abc123@o42.ingest.sentry.io/4501")).toBeNull();
    expect(parseSentryDsn("https://abc123@evil.example.com/4501")).toBeNull();
    expect(parseSentryDsn("https://abc123@sentry.io.evil.com/4501")).toBeNull();
    expect(parseSentryDsn("https://o42.ingest.sentry.io/4501")).toBeNull();
    expect(parseSentryDsn("https://abc123@o42.ingest.sentry.io/notanumber")).toBeNull();
  });
});

describe("scrubForSentry", () => {
  it("redacts guest/host tokens, codes, PINs, phones and emails", () => {
    const dirty =
      `boom token=${TOKEN43} host=${TOKEN43} code=482913 pin: 1234 ` +
      `phone +20 100 123 4567 mail guest@example.com /invite/${TOKEN43}?x=1`;
    const clean = scrubForSentry(dirty);
    expect(clean).not.toContain(TOKEN43);
    expect(clean).not.toContain("482913");
    expect(clean).not.toContain("1234");
    expect(clean).not.toContain("100 123 4567");
    expect(clean).not.toContain("guest@example.com");
    expect(clean).toContain("[REDACTED]");
  });
  it("keeps ordinary diagnostic text and caps length", () => {
    expect(scrubForSentry("db timeout on POST /api/events")).toContain("db timeout");
    expect(scrubForSentry("x".repeat(5000)).length).toBeLessThanOrEqual(1000);
  });
});

describe("buildSentryEnvelope", () => {
  it("contains only scrubbed fields, no request body/headers/user", () => {
    const env = buildSentryEnvelope(
      { event: "api.error", route: `POST /api/invite/${TOKEN43}/hold`, code: "INTERNAL_ERROR", message: `fail ${TOKEN43}` },
      { environment: "production", release: "16cc2c07ffb4" },
    );
    expect(env).not.toContain(TOKEN43);
    const payload = JSON.parse(env.split("\n")[2]);
    expect(payload.level).toBe("error");
    expect(payload.environment).toBe("production");
    expect(payload.request).toBeUndefined();
    expect(payload.user).toBeUndefined();
    expect(payload.tags.code).toBe("INTERNAL_ERROR");
  });
});

describe("reportToSentry", () => {
  it("is a no-op when SENTRY_DSN is unset (OFF by default)", async () => {
    const fetchFn = vi.fn();
    const sent = await reportToSentry({ event: "api.error" }, { env: {}, fetchFn });
    expect(sent).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("posts one scrubbed envelope when DSN is set", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    const sent = await reportToSentry(
      { event: "api.error", message: `secret ${TOKEN43}` },
      { env: { SENTRY_DSN: DSN }, fetchFn },
    );
    expect(sent).toBe(true);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://o42.ingest.de.sentry.io/api/4501/envelope/");
    expect(String(init.body)).not.toContain(TOKEN43);
    expect((init.headers as Record<string, string>)["X-Sentry-Auth"]).toContain("sentry_key=abc123");
  });
  it("never throws when the network fails or DSN is bogus", async () => {
    const fetchFn = vi.fn(async () => { throw new Error("down"); });
    await expect(
      reportToSentry({ event: "api.error" }, { env: { SENTRY_DSN: DSN }, fetchFn }),
    ).resolves.toBe(false);
    await expect(
      reportToSentry({ event: "api.error" }, { env: { SENTRY_DSN: "junk" }, fetchFn }),
    ).resolves.toBe(false);
  });
});
