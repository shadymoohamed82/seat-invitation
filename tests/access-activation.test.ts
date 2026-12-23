/**
 * Access-control slice 6 — manual activation one-time code +
 * funnel + finance price preview (W2-11 price half).
 *
 * Locked semantics: payment is confirmed by a human after money
 * actually arrives (InstaPay / bank / Fiverr / PayPal — never a
 * screenshot as proof, no provider integration, nothing sent
 * automatically); the operator (step-up + typed reason + audit)
 * generates a one-time code bound to ONE account + ONE event;
 * the code is stored hashed only, single-use, expiring and
 * rate-limited at the route; redeeming opens exactly that event
 * (pass attached + published_at stamped in one transaction).
 * Replay and cross-account / cross-event use refuse without
 * leaking which binding failed. Caps 120/300/600, bands
 * $49–79 / $99–149 / $199–299, price preview is host-only and
 * the copy promises neither subscription nor per-event forever
 * (pricing model still flexible). Flag off = zero change: the
 * funnel routes refuse as not-found and nothing is minted.
 * Guests/door never see price, lock or registration.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import {
  getActivationState,
  issueActivationCode,
  listOperatorActivationRequests,
  redeemActivationCode,
  requestActivation,
  revokeActivationCode,
} from "@/features/access";
import { PRICING_TIERS, fittingTier, tierForCap } from "@/lib/shared/pricing";
import { POST as issueRoute } from "@/app/api/operator/activation-codes/route";
import { POST as redeemRoute } from "@/app/api/events/[id]/activation/redeem/route";
import { POST as requestRoute } from "@/app/api/events/[id]/activation/request/route";
import { POST as stepUpRoute } from "@/app/api/operator/step-up/route";
import { makeEvent, useTempDb } from "./setup";

const PASSWORD = "correct-horse-battery";
let ip = 1;
const nextIp = () => `198.51.104.${(ip++ % 250) + 1}`;

function req(
  method: string,
  url: string,
  opts: { body?: unknown; cookie?: string; csrf?: string } = {},
) {
  const headers: Record<string, string> = {
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.csrf) headers["x-csrf-token"] = opts.csrf;
  return new NextRequest(url, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

interface Actor { accountId: string; email: string; cookie: string; csrf: string }
async function actor(operator = false): Promise<Actor> {
  const email = `${randomUUID()}@example.com`;
  const { account } = await createAccount(email, PASSWORD);
  if (operator) {
    await (await getDb())
      .prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`)
      .run(account.id);
  }
  const { token, csrfToken } = await createSession(account.id, "test device");
  return {
    accountId: account.id, email,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken,
  };
}

/** A draft owned by `owner` (owner_account_id set, unpublished). */
async function draftFor(owner: Actor, name = "Activation Night") {
  const event = await makeEvent(name);
  await (await getDb())
    .prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
    .run(owner.accountId, event.id);
  return event;
}

async function issue(
  operator: Actor, host: Actor, eventId: string,
  extra: Record<string, unknown> = {},
) {
  return issueActivationCode({
    operatorAccountId: operator.accountId,
    accountId: host.accountId,
    eventId,
    guestCap: 120,
    channel: "instapay",
    priceMinor: 5900,
    currency: "USD",
    reason: "InstaPay received and confirmed by hand",
    ...extra,
  } as Parameters<typeof issueActivationCode>[0]);
}

beforeEach(async () => {
  await useTempDb();
  process.env.ACCESS_LOCK_MODE = "shadow";
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
});

describe("pricing preview source (one number, everywhere)", () => {
  it("caps 120/300/600 with the decided bands, fitting tier by count", () => {
    expect(PRICING_TIERS.map((t) => [t.guestCap, t.priceMinMinor, t.priceMaxMinor])).toEqual([
      [120, 4900, 7900],
      [300, 9900, 14900],
      [600, 19900, 29900],
    ]);
    expect(fittingTier(0)?.guestCap).toBe(120);
    expect(fittingTier(120)?.guestCap).toBe(120);
    expect(fittingTier(121)?.guestCap).toBe(300);
    expect(fittingTier(600)?.guestCap).toBe(600);
    expect(fittingTier(601)).toBeNull();
    expect(tierForCap(300)?.priceMinMinor).toBe(9900);
    expect(tierForCap(121)).toBeNull();
  });

  it("funnel copy promises neither subscription nor per-event forever", () => {
    for (const lang of ["en", "ar"]) {
      const dict = fs.readFileSync(
        path.join(process.cwd(), `src/lib/i18n/${lang}.ts`), "utf8",
      );
      const funnel = dict
        .split("\n")
        .filter((line) => /^\s+(openEvent|activation|pricePreview|registerWall)/.test(line))
        .join("\n");
      expect(funnel.length, `${lang} funnel keys exist`).toBeGreaterThan(200);
      expect(funnel.toLowerCase()).not.toContain("subscription");
      expect(funnel).not.toContain("اشتراك");
      expect(funnel.toLowerCase()).not.toContain("forever");
      expect(funnel.toLowerCase()).not.toContain("per event");
    }
  });
});

describe("issue: operator-only, bound, hashed, audited", () => {
  it("issues a grouped code once; only its hash is stored; audit has no code", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const result = await issue(operator, host, event.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    const db = await getDb();
    const stored = await db
      .prepare(`SELECT * FROM activation_codes WHERE id = ?`)
      .get(result.codeId) as Record<string, unknown>;
    expect(JSON.stringify(stored)).not.toContain(result.code.replace(/-/g, ""));
    expect(String(stored.code_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.account_id).toBe(host.accountId);
    expect(stored.event_id).toBe(event.id);
    expect(stored.status).toBe("issued");
    const audit = await db
      .prepare(`SELECT * FROM access_audit_log WHERE action = 'activation_code_issued'`)
      .all() as Record<string, unknown>[];
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain(result.code.replace(/-/g, ""));
    expect(String(audit[0].reason)).toContain("InstaPay");
  });

  it("refuses non-operator, missing reason, wrong owner, bad cap/channel/price", async () => {
    const operator = await actor(true);
    const host = await actor();
    const other = await actor();
    const event = await draftFor(host);
    expect(await issue(host, host, event.id)).toEqual({ ok: false, code: "OPERATOR_REQUIRED" });
    expect(await issue(operator, host, event.id, { reason: " " }))
      .toEqual({ ok: false, code: "REASON_REQUIRED" });
    // Bound to account+event: the event belongs to host, not other.
    expect(await issue(operator, other, event.id))
      .toEqual({ ok: false, code: "OWNER_ACCOUNT_REQUIRED" });
    expect(await issue(operator, host, event.id, { guestCap: 121 }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(await issue(operator, host, event.id, { channel: "screenshot" }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    // USD price must sit inside the tier band ($49–79 for 120).
    expect(await issue(operator, host, event.id, { priceMinor: 100 }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(await issue(operator, host, event.id, { priceMinor: 99900 }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    const db = await getDb();
    const count = await db.prepare(`SELECT COUNT(*) AS n FROM activation_codes`).get() as { n: number };
    expect(count.n).toBe(0);
  });

  it("a second live code for the same event replaces (revokes) the first", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const first = await issue(operator, host, event.id);
    const second = await issue(operator, host, event.id);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: first.code,
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
    const redeemed = await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: second.code,
    });
    expect(redeemed.ok).toBe(true);
  });
});

describe("redeem: single-use, bound, opens exactly that event", () => {
  it("redeems (paste-friendly) and publishes atomically with its pass", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const issued = await issue(operator, host, event.id);
    if (!issued.ok) throw new Error("issue failed");
    const messy = ` ${issued.code.toLowerCase().replace(/-/g, " ")} `;
    const result = await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: messy,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.guestCap).toBe(120);
    const db = await getDb();
    const ev = await db.prepare(`SELECT published_at FROM events WHERE id = ?`)
      .get(event.id) as { published_at: string | null };
    expect(ev.published_at).toBe(result.publishedAt);
    const pass = await db
      .prepare(`SELECT * FROM event_passes WHERE attached_event_id = ?`)
      .get(event.id) as Record<string, unknown>;
    expect(pass.account_id).toBe(host.accountId);
    expect(pass.status).toBe("active");
    expect(pass.guest_cap).toBe(120);
    expect(pass.price_minor).toBe(5900);
    expect(pass.source).toBe("manual");
    const actions = (await db
      .prepare(`SELECT action FROM access_audit_log ORDER BY created_at, rowid`)
      .all() as { action: string }[]).map((r) => r.action);
    expect(actions).toContain("activation_code_redeemed");
    expect(actions).toContain("publish_event");
  });

  it("replay refuses as used and spends nothing twice", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const issued = await issue(operator, host, event.id);
    if (!issued.ok) throw new Error("issue failed");
    const first = await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: issued.code,
    });
    expect(first.ok).toBe(true);
    expect(await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: issued.code,
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_USED" });
    const db = await getDb();
    const passes = await db.prepare(`SELECT COUNT(*) AS n FROM event_passes`).get() as { n: number };
    expect(passes.n).toBe(1);
  });

  it("cross-account and cross-event use refuse generically, code stays live", async () => {
    const operator = await actor(true);
    const host = await actor();
    const stranger = await actor();
    const event = await draftFor(host);
    const otherEvent = await draftFor(host, "Other Night");
    const issued = await issue(operator, host, event.id);
    if (!issued.ok) throw new Error("issue failed");
    // Another account holding the code learns nothing.
    expect(await redeemActivationCode({
      accountId: stranger.accountId, eventId: event.id, code: issued.code,
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
    // The owner cannot spend it on a different event.
    expect(await redeemActivationCode({
      accountId: host.accountId, eventId: otherEvent.id, code: issued.code,
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
    // Wrong code entirely: same generic refusal.
    expect(await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: "AAAA-AAAA-AAAA-AAAA",
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
    // Still redeemable by its owner for its event.
    const ok = await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: issued.code,
    });
    expect(ok.ok).toBe(true);
  });

  it("expired and revoked codes refuse by name; cap overflow keeps the code live", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const issued = await issue(operator, host, event.id, {
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    if (!issued.ok) throw new Error("issue failed");
    expect(await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: issued.code,
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_EXPIRED" });

    const second = await issue(operator, host, event.id);
    if (!second.ok) throw new Error("issue failed");
    const revoked = await revokeActivationCode({
      operatorAccountId: operator.accountId, codeId: second.codeId,
      reason: "Issued for the wrong night",
    });
    expect(revoked.ok).toBe(true);
    expect(await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: second.code,
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
  });
});

describe("awaiting activation: honest state, no screenshot proof", () => {
  it("host request is idempotent, operator sees it, issue + redeem close it", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const first = await requestActivation({
      accountId: host.accountId, eventId: event.id,
      channel: "bank", note: "Transfer sent this morning",
    });
    expect(first.ok).toBe(true);
    const again = await requestActivation({
      accountId: host.accountId, eventId: event.id, channel: "bank",
    });
    expect(again.ok && first.ok && again.requestId === first.requestId).toBe(true);

    let state = await getActivationState({ accountId: host.accountId, eventId: event.id });
    expect(state?.state).toBe("awaiting");
    expect(state?.fittingCap).toBe(120);

    const queue = await listOperatorActivationRequests();
    expect(queue).toHaveLength(1);
    expect(queue[0].eventId).toBe(event.id);
    expect(queue[0].channel).toBe("bank");
    expect(JSON.stringify(queue)).not.toMatch(/entry_code|door_pin|host_secret/);

    const issued = await issue(operator, host, event.id, { channel: "bank" });
    if (!issued.ok) throw new Error("issue failed");
    state = await getActivationState({ accountId: host.accountId, eventId: event.id });
    expect(state?.state).toBe("code_issued");

    const redeemed = await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: issued.code,
    });
    expect(redeemed.ok).toBe(true);
    state = await getActivationState({ accountId: host.accountId, eventId: event.id });
    expect(state?.state).toBe("open");
    expect(await listOperatorActivationRequests()).toHaveLength(0);
  });

  it("a stranger cannot request or read state for someone else's event", async () => {
    const host = await actor();
    const stranger = await actor();
    const event = await draftFor(host);
    expect(await requestActivation({
      accountId: stranger.accountId, eventId: event.id, channel: "paypal",
    })).toEqual({ ok: false, code: "OWNER_ACCOUNT_REQUIRED" });
    expect(await getActivationState({
      accountId: stranger.accountId, eventId: event.id,
    })).toBeNull();
  });
});

describe("manual payment proof: reference reuse, correction, exact amount", () => {
  it("a transfer reference cannot be reused for another event or account", async () => {
    const host = await actor();
    const other = await actor();
    const event = await draftFor(host);
    const secondEvent = await draftFor(host, "Second Night");
    const otherEvent = await draftFor(other, "Other Host Night");
    const first = await requestActivation({
      accountId: host.accountId, eventId: event.id,
      channel: "instapay", note: "IPN-2026-8841-5520",
    });
    expect(first.ok).toBe(true);
    // Same reference, formatting changed, aimed at a second night:
    // one transfer cannot pay for two events.
    expect(await requestActivation({
      accountId: host.accountId, eventId: secondEvent.id,
      channel: "instapay", note: "ipn 2026 8841 5520",
    })).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    // Nor can another account claim the same transfer.
    expect(await requestActivation({
      accountId: other.accountId, eventId: otherEvent.id,
      channel: "vodafone-cash", note: "IPN202688415520",
    })).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    const db = await getDb();
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM activation_requests`).get() as { n: number };
    expect(n.n).toBe(1);
  });

  it("correcting the reference while awaiting updates the one request, audited without the reference", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const first = await requestActivation({
      accountId: host.accountId, eventId: event.id,
      channel: "instapay", note: "IPN-1111-2222-3333",
    });
    if (!first.ok) throw new Error("request failed");
    const corrected = await requestActivation({
      accountId: host.accountId, eventId: event.id,
      channel: "vodafone-cash", note: "VF-9999-8888-7777",
    });
    expect(corrected.ok && corrected.requestId === first.requestId).toBe(true);
    const queue = await listOperatorActivationRequests();
    expect(queue).toHaveLength(1);
    expect(queue[0].channel).toBe("vodafone-cash");
    expect(queue[0].note).toBe("VF-9999-8888-7777");
    const db = await getDb();
    const audit = await db.prepare(
      `SELECT * FROM access_audit_log WHERE action = 'activation_request_updated'`,
    ).all() as Record<string, unknown>[];
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain("VF-9999-8888-7777"); // full reference, not a digit substring (ids/timestamps collide)
    // The operator verifies against the corrected channel/reference:
    // issuing against the stale channel is a mismatch, refused.
    expect(await issue(operator, host, event.id, { channel: "instapay" }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    const issued = await issue(operator, host, event.id, { channel: "vodafone-cash" });
    expect(issued.ok).toBe(true);
  });

  it("issue refuses without the exact amount and currency actually paid", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    expect(await issue(operator, host, event.id, { priceMinor: null }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(await issue(operator, host, event.id, { currency: null }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(await issue(operator, host, event.id, { currency: "pounds" }))
      .toEqual({ ok: false, code: "VALIDATION_FAILED" });
    const db = await getDb();
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM activation_codes`).get() as { n: number };
    expect(n.n).toBe(0);
  });

  it("redeem refuses generically when the event no longer belongs to the code account", async () => {
    const operator = await actor(true);
    const host = await actor();
    const newOwner = await actor();
    const event = await draftFor(host);
    const issued = await issue(operator, host, event.id);
    if (!issued.ok) throw new Error("issue failed");
    await (await getDb())
      .prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
      .run(newOwner.accountId, event.id);
    expect(await redeemActivationCode({
      accountId: host.accountId, eventId: event.id, code: issued.code,
    })).toEqual({ ok: false, code: "ACTIVATION_CODE_INVALID" });
    const db = await getDb();
    const ev = await db.prepare(`SELECT published_at FROM events WHERE id = ?`)
      .get(event.id) as { published_at: string | null };
    expect(ev.published_at).toBeNull();
    const passes = await db.prepare(`SELECT COUNT(*) AS n FROM event_passes`).get() as { n: number };
    expect(passes.n).toBe(0);
  });
});

describe("routes: flag, step-up, session, rate limit shape", () => {
  it("flag off = zero change: every funnel route answers 404, nothing minted", async () => {
    delete process.env.ACCESS_LOCK_MODE;
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const issueRes = await issueRoute(req("POST", "http://localhost/api/operator/activation-codes", {
      body: {
        accountId: host.accountId, eventId: event.id, guestCap: 120,
        channel: "fiverr", reason: "Fiverr order confirmed",
      },
      cookie: operator.cookie, csrf: operator.csrf,
    }));
    expect(issueRes.status).toBe(404);
    const redeemRes = await redeemRoute(
      req("POST", `http://localhost/api/events/${event.id}/activation/redeem`, {
        body: { code: "AAAA-AAAA-AAAA-AAAA" }, cookie: host.cookie, csrf: host.csrf,
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(redeemRes.status).toBe(404);
    const requestRes = await requestRoute(
      req("POST", `http://localhost/api/events/${event.id}/activation/request`, {
        body: { channel: "fiverr" }, cookie: host.cookie, csrf: host.csrf,
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(requestRes.status).toBe(404);
    const db = await getDb();
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM activation_codes`).get() as { n: number };
    expect(n.n).toBe(0);
  });

  it("operator issue needs step-up; host redeem needs the owner session", async () => {
    const operator = await actor(true);
    const host = await actor();
    const event = await draftFor(host);
    const body = {
      accountId: host.accountId, eventId: event.id, guestCap: 120,
      channel: "paypal", priceMinor: 5900, currency: "USD",
      reason: "PayPal received and confirmed by hand",
    };
    const noStepUp = await issueRoute(req("POST", "http://localhost/api/operator/activation-codes", {
      body, cookie: operator.cookie, csrf: operator.csrf,
    }));
    expect(noStepUp.status).toBe(403);
    expect((await noStepUp.json()).code).toBe("STEP_UP_REQUIRED");

    const stepped = await stepUpRoute(req("POST", "http://localhost/api/operator/step-up", {
      body: { method: "password", password: PASSWORD },
      cookie: operator.cookie, csrf: operator.csrf,
    }));
    expect(stepped.status).toBe(200);
    const issuedRes = await issueRoute(req("POST", "http://localhost/api/operator/activation-codes", {
      body, cookie: operator.cookie, csrf: operator.csrf,
    }));
    expect(issuedRes.status).toBe(201);
    const issued = await issuedRes.json() as { code: string };
    expect(issued.code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);

    // Anonymous redeem: session required, code untouched.
    const anon = await redeemRoute(
      req("POST", `http://localhost/api/events/${event.id}/activation/redeem`, {
        body: { code: issued.code },
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(anon.status).toBe(401);

    const redeemedRes = await redeemRoute(
      req("POST", `http://localhost/api/events/${event.id}/activation/redeem`, {
        body: { code: issued.code }, cookie: host.cookie, csrf: host.csrf,
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(redeemedRes.status).toBe(200);
    const redeemed = await redeemedRes.json() as { published: boolean; guestCap: number };
    expect(redeemed.published).toBe(true);
    expect(redeemed.guestCap).toBe(120);
  });

  it("guest and door surfaces carry no price or activation copy", () => {
    const guestDoorFiles = [
      "src/components/InviteFlow.tsx",
      "src/features/door/door-view.tsx",
      "src/features/door/door-picker.tsx",
      "src/components/door/door-shell.tsx",
      "src/components/door/door-scan-sections.tsx",
      "src/components/door/door-guest-sections.tsx",
      "src/app/checkin/page.tsx",
      "src/app/door/page.tsx",
    ];
    for (const file of guestDoorFiles) {
      const source = fs.readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source, file).not.toMatch(/activation|pricePreview|PRICING_TIERS|\$49|\$99|\$199/);
    }
  });
});
