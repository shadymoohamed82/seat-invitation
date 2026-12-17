/**
 * Ops-system slice — pure contracts for the genuinely missing
 * operational pieces: usage-limit checking (plan-agnostic),
 * webhook signing/verification (contract only, no sending), and
 * a shared job retry / dead-letter policy. Automation already
 * owns its outbox retry; these modules must not become a second
 * engine, an auto-send path, or a price/plan invention.
 */
import { describe, expect, it } from "vitest";
import {
  checkUsage, checkUsageSnapshot, periodKey, nextPeriodStart,
} from "@/lib/ops-entitlements";
import {
  signWebhook, verifyWebhook, buildWebhookBody, validateWebhookEndpoint,
  webhookDeliveryDecision, webhookBindingHash, classifyDeliveryOutcome,
} from "@/lib/ops-webhooks";
import {
  nextRetry, classifyHttpStatus, classifyErrorCode, redriveDecision,
  assessQueueHealth, isLeaseStale,
} from "@/lib/ops-jobs";

describe("usage limits (plan-agnostic, inert by default)", () => {
  it("mode off never blocks, even far over the limit", () => {
    const r = checkUsage({ meter: "active_events", used: 999, limit: 3, delta: 1 });
    expect(r.allowed).toBe(true);
    expect(r.wouldBlock).toBe(true);
    expect(r.mode).toBe("off");
  });

  it("shadow reports wouldBlock but still allows; enforce blocks growth", () => {
    const shadow = checkUsage({
      meter: "active_events", used: 3, limit: 3, delta: 1, mode: "shadow",
    });
    expect(shadow.allowed).toBe(true);
    expect(shadow.wouldBlock).toBe(true);
    const enforce = checkUsage({
      meter: "active_events", used: 3, limit: 3, delta: 1, mode: "enforce",
    });
    expect(enforce.allowed).toBe(false);
    expect(enforce.reason).toBe("limit_exceeded");
    expect(enforce.remaining).toBe(0);
  });

  it("exactly at the limit is allowed; shrinking is always allowed", () => {
    expect(checkUsage({
      meter: "team_members", used: 4, limit: 5, delta: 1, mode: "enforce",
    }).allowed).toBe(true);
    // Already over (grandfathered): shrinking never traps the host.
    expect(checkUsage({
      meter: "team_members", used: 9, limit: 5, delta: -1, mode: "enforce",
    }).allowed).toBe(true);
    expect(checkUsage({
      meter: "team_members", used: 9, limit: 5, delta: 0, mode: "enforce",
    }).allowed).toBe(true);
  });

  it("null limit is unlimited; warning starts at 80 percent", () => {
    const unlim = checkUsage({
      meter: "ai_calls", used: 10_000, limit: null, delta: 1, mode: "enforce",
    });
    expect(unlim.allowed).toBe(true);
    expect(unlim.remaining).toBeNull();
    expect(unlim.level).toBe("ok");
    expect(checkUsage({
      meter: "ai_calls", used: 79, limit: 100, delta: 0, mode: "enforce",
    }).level).toBe("ok");
    expect(checkUsage({
      meter: "ai_calls", used: 80, limit: 100, delta: 0, mode: "enforce",
    }).level).toBe("warning");
    expect(checkUsage({
      meter: "ai_calls", used: 100, limit: 100, delta: 0, mode: "enforce",
    }).level).toBe("exhausted");
  });

  it("guest and door audiences never see a lock or numbers", () => {
    for (const audience of ["guest", "door"] as const) {
      const r = checkUsage({
        meter: "active_events", used: 999, limit: 1, delta: 1,
        mode: "enforce", audience,
      });
      expect(r.allowed).toBe(true);
      expect(r.reason).toBe("not_applicable");
      expect(r.remaining).toBeNull();
      expect(r.utilization).toBeNull();
      expect(JSON.stringify(r)).not.toContain("999");
    }
  });

  it("rejects invalid numbers instead of guessing", () => {
    expect(() => checkUsage({ meter: "active_events", used: -1, limit: 3, delta: 1 }))
      .toThrow(TypeError);
    expect(() => checkUsage({ meter: "active_events", used: 1.5, limit: 3, delta: 1 }))
      .toThrow(TypeError);
    expect(() => checkUsage({ meter: "active_events", used: 1, limit: -3, delta: 1 }))
      .toThrow(TypeError);
    expect(() => checkUsage({
      meter: "Bad Meter" as never, used: 1, limit: 3, delta: 1,
    }))
      .toThrow(TypeError);
    expect(() => checkUsage({
      meter: "active_events", used: 1, limit: 3, delta: Number.NaN,
    })).toThrow(TypeError);
  });

  it("snapshot verdict is the worst meter, deterministic order", () => {
    const s = checkUsageSnapshot([
      { meter: "team_members", used: 1, limit: 5, delta: 1 },
      { meter: "active_events", used: 3, limit: 3, delta: 1 },
    ], "enforce");
    expect(s.allowed).toBe(false);
    expect(s.blocking).toEqual(["active_events"]);
    expect(s.results.map((r) => r.meter)).toEqual(["active_events", "team_members"]);
  });

  it("period keys are UTC and roll over cleanly", () => {
    const d = new Date("2026-12-31T23:59:59Z");
    expect(periodKey(d, "month")).toBe("2026-12");
    expect(periodKey(d, "day")).toBe("2026-12-31");
    expect(nextPeriodStart(d, "month").toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(nextPeriodStart(d, "day").toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("webhook signing contract (no sending anywhere)", () => {
  const secret = "whsec_test_secret_at_least_16";
  const body = buildWebhookBody({
    id: "evt_123", type: "guest.rsvp_confirmed",
    createdAt: "2026-12-17T12:00:00.000Z", occasionId: "occ-1",
    data: { guestId: "g-1", confirmedCount: 4 },
  });

  it("body is canonical JSON: key order in data does not matter", () => {
    const again = buildWebhookBody({
      id: "evt_123", type: "guest.rsvp_confirmed",
      createdAt: "2026-12-17T12:00:00.000Z", occasionId: "occ-1",
      data: { confirmedCount: 4, guestId: "g-1" },
    });
    expect(again).toBe(body);
    expect(JSON.parse(body)).toEqual({
      id: "evt_123", type: "guest.rsvp_confirmed",
      createdAt: "2026-12-17T12:00:00.000Z", occasionId: "occ-1",
      data: { confirmedCount: 4, guestId: "g-1" },
    });
  });

  it("payload refuses PII-shaped keys", () => {
    for (const key of ["phone", "email", "name", "token", "entryCode"]) {
      expect(() => buildWebhookBody({
        id: "evt_1", type: "guest.rsvp_confirmed",
        createdAt: "2026-12-17T12:00:00.000Z", occasionId: null,
        data: { [key]: "x" },
      })).toThrow(TypeError);
    }
  });

  it("sign then verify round-trips; tampering and wrong secret fail", () => {
    const header = signWebhook({ secret, timestampSeconds: 1_700_000_000, body });
    expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
    expect(verifyWebhook({
      secret, header, body, nowSeconds: 1_700_000_100,
    })).toEqual({ ok: true });
    expect(verifyWebhook({
      secret, header, body: `${body} `, nowSeconds: 1_700_000_100,
    }).ok).toBe(false);
    expect(verifyWebhook({
      secret: "whsec_other_secret_at_least_16", header, body,
      nowSeconds: 1_700_000_100,
    }).ok).toBe(false);
  });

  it("replay window rejects stale and far-future timestamps", () => {
    const header = signWebhook({ secret, timestampSeconds: 1_700_000_000, body });
    expect(verifyWebhook({
      secret, header, body, nowSeconds: 1_700_000_000 + 301,
    })).toEqual({ ok: false, reason: "timestamp_outside_tolerance" });
    expect(verifyWebhook({
      secret, header, body, nowSeconds: 1_700_000_000 - 301,
    }).ok).toBe(false);
    expect(verifyWebhook({
      secret, header, body, nowSeconds: 1_700_000_000 + 300,
    }).ok).toBe(true);
  });

  it("secret rotation: any listed secret verifies, malformed headers do not", () => {
    const header = signWebhook({ secret, timestampSeconds: 1_700_000_000, body });
    expect(verifyWebhook({
      secret: ["whsec_new_secret_at_least_16xx", secret], header, body,
      nowSeconds: 1_700_000_000,
    }).ok).toBe(true);
    for (const bad of ["", "v1=abc", "t=abc,v1=00", `t=1700000000,v1=${"0".repeat(64)}`]) {
      expect(verifyWebhook({
        secret, header: bad, body, nowSeconds: 1_700_000_000,
      }).ok).toBe(false);
    }
    expect(() => signWebhook({ secret: "short", timestampSeconds: 1, body }))
      .toThrow(TypeError);
  });

  it("endpoint validation refuses SSRF-shaped URLs", () => {
    expect(validateWebhookEndpoint("https://hooks.example.com/seat").ok).toBe(true);
    for (const url of [
      "http://hooks.example.com/seat",
      "https://localhost/hook",
      "https://127.0.0.1/hook",
      "https://10.0.0.5/hook",
      "https://192.168.1.1/hook",
      "https://172.16.0.1/hook",
      "https://[::1]/hook",
      "https://user:pass@hooks.example.com/hook",
      "https://hooks.example.com/hook#frag",
      "not a url",
    ]) {
      expect(validateWebhookEndpoint(url).ok, url).toBe(false);
    }
  });

  it("delivery needs enablement plus a human approval bound to the body", () => {
    const hash = webhookBindingHash(body);
    const base = {
      enabled: true, endpointUrl: "https://hooks.example.com/seat",
      body, nowMs: Date.parse("2026-12-17T12:05:00Z"),
    };
    expect(webhookDeliveryDecision(base).allowed).toBe(false);
    expect(webhookDeliveryDecision({ ...base, enabled: false, approval: {
      approvedBy: "organizer-1", approvedAtMs: base.nowMs, bindingHash: hash,
    } }).allowed).toBe(false);
    expect(webhookDeliveryDecision({ ...base, approval: {
      approvedBy: "organizer-1", approvedAtMs: base.nowMs, bindingHash: "0".repeat(64),
    } }).allowed).toBe(false);
    expect(webhookDeliveryDecision({ ...base, approval: {
      approvedBy: "organizer-1",
      approvedAtMs: base.nowMs - 25 * 60 * 60 * 1000, bindingHash: hash,
    } }).allowed).toBe(false);
    expect(webhookDeliveryDecision({ ...base, approval: {
      approvedBy: "organizer-1", approvedAtMs: base.nowMs, bindingHash: hash,
    } })).toEqual({ allowed: true, reason: "approved" });
  });

  it("delivery outcomes classify retryable vs permanent", () => {
    expect(classifyDeliveryOutcome(200)).toBe("succeeded");
    expect(classifyDeliveryOutcome(204)).toBe("succeeded");
    expect(classifyDeliveryOutcome(500)).toBe("retryable");
    expect(classifyDeliveryOutcome(429)).toBe("retryable");
    expect(classifyDeliveryOutcome(404)).toBe("permanent");
    expect(classifyDeliveryOutcome(410)).toBe("permanent");
    expect(classifyDeliveryOutcome(null)).toBe("retryable");
  });
});

describe("shared job retry / dead-letter policy", () => {
  it("backoff grows exponentially, is capped, jitter is deterministic per seed", () => {
    const a = nextRetry({
      attempt: 1, maxAttempts: 5, baseMs: 30_000, seed: "run-1", nowMs: 0,
    });
    const b = nextRetry({
      attempt: 1, maxAttempts: 5, baseMs: 30_000, seed: "run-1", nowMs: 0,
    });
    expect(a).toEqual(b);
    expect(a.action).toBe("retry");
    if (a.action === "retry") {
      expect(a.delayMs).toBeGreaterThanOrEqual(15_000);
      expect(a.delayMs).toBeLessThanOrEqual(30_000);
      expect(a.nextAttemptAtMs).toBe(a.delayMs);
    }
    const later = nextRetry({
      attempt: 4, maxAttempts: 5, baseMs: 30_000, seed: "run-1", nowMs: 0,
    });
    if (later.action === "retry" && a.action === "retry") {
      expect(later.delayMs).toBeGreaterThan(a.delayMs);
    }
    const capped = nextRetry({
      attempt: 9, maxAttempts: 10, baseMs: 3_600_000, seed: "x", nowMs: 0,
    });
    if (capped.action === "retry") expect(capped.delayMs).toBeLessThanOrEqual(3_600_000);
  });

  it("exhausted or permanent failures dead-letter, never retry forever", () => {
    expect(nextRetry({
      attempt: 5, maxAttempts: 5, baseMs: 1000, seed: "s", nowMs: 0,
    }).action).toBe("dead_letter");
    expect(nextRetry({
      attempt: 1, maxAttempts: 5, baseMs: 1000, seed: "s", nowMs: 0,
      retryable: false,
    }).action).toBe("dead_letter");
    expect(() => nextRetry({
      attempt: 0, maxAttempts: 5, baseMs: 1000, seed: "s", nowMs: 0,
    })).toThrow(TypeError);
    expect(() => nextRetry({
      attempt: 1, maxAttempts: 99, baseMs: 1000, seed: "s", nowMs: 0,
    })).toThrow(TypeError);
  });

  it("different seeds spread retries (no thundering herd)", () => {
    const delays = new Set(Array.from({ length: 20 }, (_, i) => {
      const r = nextRetry({
        attempt: 2, maxAttempts: 5, baseMs: 60_000, seed: `job-${i}`, nowMs: 0,
      });
      return r.action === "retry" ? r.delayMs : -1;
    }));
    expect(delays.size).toBeGreaterThan(10);
  });

  it("error classification: transient retries, validation/auth does not", () => {
    expect(classifyHttpStatus(503)).toBe("retryable");
    expect(classifyHttpStatus(408)).toBe("retryable");
    expect(classifyHttpStatus(400)).toBe("permanent");
    expect(classifyHttpStatus(401)).toBe("permanent");
    expect(classifyErrorCode("ECONNRESET")).toBe("retryable");
    expect(classifyErrorCode("ETIMEDOUT")).toBe("retryable");
    expect(classifyErrorCode("VALIDATION_FAILED")).toBe("permanent");
    expect(classifyErrorCode("SOMETHING_UNKNOWN")).toBe("retryable");
  });

  it("redrive is human-only, bounded, and cooled down", () => {
    const now = 1_000_000_000;
    const base = {
      status: "dead_letter", redriveCount: 0,
      deadLetteredAtMs: now - 10 * 60 * 1000, nowMs: now,
    };
    expect(redriveDecision({ ...base, actorKind: "system" }).allowed).toBe(false);
    expect(redriveDecision({ ...base, actorKind: "agent" }).allowed).toBe(false);
    expect(redriveDecision({ ...base, actorKind: "human" }).allowed).toBe(true);
    expect(redriveDecision({
      ...base, actorKind: "human", redriveCount: 3,
    }).allowed).toBe(false);
    expect(redriveDecision({
      ...base, actorKind: "human", deadLetteredAtMs: now - 1000,
    }).allowed).toBe(false);
    expect(redriveDecision({
      ...base, actorKind: "human", status: "pending",
    }).allowed).toBe(false);
  });

  it("queue health verdicts name reasons, counts only", () => {
    expect(assessQueueHealth({
      pending: 0, dispatching: 0, deadLetters: 0,
      oldestPendingAgeMs: null, oldestDeadLetterAgeMs: null,
    })).toEqual({ level: "ok", reasons: [] });
    const warn = assessQueueHealth({
      pending: 5, dispatching: 1, deadLetters: 1,
      oldestPendingAgeMs: 20 * 60 * 1000, oldestDeadLetterAgeMs: 60 * 1000,
    });
    expect(warn.level).toBe("warning");
    expect(warn.reasons).toContain("dead_letters_present");
    expect(warn.reasons).toContain("pending_stale");
    const crit = assessQueueHealth({
      pending: 500, dispatching: 0, deadLetters: 40,
      oldestPendingAgeMs: 3 * 60 * 60 * 1000,
      oldestDeadLetterAgeMs: 48 * 60 * 60 * 1000,
    });
    expect(crit.level).toBe("critical");
  });

  it("lease staleness is a strict bound", () => {
    expect(isLeaseStale(1000, 1000 + 60_000, 60_000)).toBe(false);
    expect(isLeaseStale(1000, 1000 + 60_001, 60_000)).toBe(true);
  });
});
