/**
 * Conversion measurement (market-prep, Egypt beachhead).
 * Transform6 moved the public face to /ar|/en URLs; the analytics
 * redactor and growth buckets never followed, so the Arabic
 * landing/discovery funnel bucketed as /[other] and UTM/persona
 * attribution was dropped. Also: operator actuals were all-time
 * totals with no aligned window, so signup -> create -> publish
 * -> pay could not be read for any period.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { redactAnalyticsUrl } from "@/lib/shared/analytics-url";
import {
  growthAttributionAllowed, growthBucketForRoute, growthPersonaQuery,
} from "@/lib/shared/growth-funnel";
import { getDb, nowIso } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { getOperatorOverview } from "@/features/access";
import { makeEvent, useTempDb } from "./setup";

const ORIGIN = "https://seat-invitation.vercel.app";

describe("language-prefixed public routes stay measurable, nothing leaks", () => {
  it("keeps /ar and /en landing as distinct templates", () => {
    expect(redactAnalyticsUrl(`${ORIGIN}/ar`)).toBe(`${ORIGIN}/ar`);
    expect(redactAnalyticsUrl(`${ORIGIN}/en`)).toBe(`${ORIGIN}/en`);
    expect(redactAnalyticsUrl(`${ORIGIN}/ar/templates`))
      .toBe(`${ORIGIN}/ar/templates`);
    expect(redactAnalyticsUrl(`${ORIGIN}/en/solutions/egypt/engagement`))
      .toBe(`${ORIGIN}/en/solutions/egypt/[occasion]`);
  });

  it("bucketed UTM + persona survive on prefixed entry routes only", () => {
    expect(redactAnalyticsUrl(
      `${ORIGIN}/ar?utm_source=whatsapp&utm_medium=social&utm_campaign=wedding-launch&x=secret`,
    )).toBe(`${ORIGIN}/ar?utm_source=whatsapp&utm_medium=social&utm_campaign=weddings`);
    expect(redactAnalyticsUrl(
      `${ORIGIN}/ar/templates?persona=weddings&utm_source=fb`,
    )).toBe(`${ORIGIN}/ar/templates?persona=weddings&utm_source=facebook&utm_medium=other`);
  });

  it("prefixed non-public routes fail closed, credentials never survive", () => {
    for (const path of [
      "/ar/invite/tok-secret", "/en/events/abc-123", "/ar/door?event=abc&pin=1234",
      "/ar/operator", "/en/home", "/ar/unknown", "/ar/templates/extra",
    ]) {
      expect(redactAnalyticsUrl(`${ORIGIN}${path}`), path)
        .toBe(`${ORIGIN}/[other]`);
    }
  });

  it("growth buckets read prefixed templates and the missing stages", () => {
    expect(growthBucketForRoute("/ar")).toBe("landing");
    expect(growthBucketForRoute("/en/templates")).toBe("discovery");
    expect(growthBucketForRoute("/ar/solutions/egypt/[occasion]"))
      .toBe("discovery");
    expect(growthBucketForRoute("/solutions/egypt")).toBe("discovery");
    expect(growthBucketForRoute("/studio")).toBe("create");
    expect(growthAttributionAllowed("/ar")).toBe(true);
    expect(growthAttributionAllowed("/ar/invite/[token]")).toBe(false);
    expect(growthPersonaQuery("/ar/templates", "weddings"))
      .toBe("persona=weddings");
  });

  it("pricing is a measurable discovery entry in both languages", () => {
    // /pricing is in PUBLIC_PATHS, so real links are /ar/pricing
    // and /en/pricing; collapsing them to /[other] blinds the
    // visit -> signup step exactly at price evaluation.
    expect(redactAnalyticsUrl(`${ORIGIN}/ar/pricing`))
      .toBe(`${ORIGIN}/ar/pricing`);
    expect(redactAnalyticsUrl(
      `${ORIGIN}/en/pricing?utm_source=whatsapp&utm_campaign=wedding-x&email=a@b.c`,
    )).toBe(`${ORIGIN}/en/pricing?utm_source=whatsapp&utm_medium=other&utm_campaign=weddings`);
    expect(growthBucketForRoute("/pricing")).toBe("discovery");
    expect(growthBucketForRoute("/ar/pricing")).toBe("discovery");
    expect(growthBucketForRoute("/en/pricing")).toBe("discovery");
    expect(growthAttributionAllowed("/ar/pricing")).toBe(true);
  });
});

describe("operator funnel actuals are window-aligned (30d)", () => {
  beforeEach(async () => { await useTempDb(); });

  it("signup -> create -> publish -> pay counts only the window, demo out", async () => {
    const db = await getDb();
    const now = new Date();
    const recent = nowIso();
    const old = new Date(now.getTime() - 60 * 24 * 3600 * 1000).toISOString();
    const { account: host } = await createAccount(
      `host-${randomUUID()}@example.com`, "correct-horse-battery");
    const { account: stale } = await createAccount(
      `stale-${randomUUID()}@example.com`, "correct-horse-battery");
    await db.prepare(`UPDATE host_accounts SET created_at = ? WHERE id = ?`)
      .run(old, stale.id);

    const ev = await makeEvent("Funnel Wedding");
    await db.prepare(
      `UPDATE events SET owner_account_id = ?, created_at = ?, published_at = ?
       WHERE id = ?`).run(host.id, recent, recent, ev.id);
    const draft = await makeEvent("Funnel Draft");
    await db.prepare(
      `UPDATE events SET owner_account_id = ?, created_at = ? WHERE id = ?`)
      .run(host.id, recent, draft.id);
    const oldEv = await makeEvent("Old Night");
    await db.prepare(
      `UPDATE events SET owner_account_id = ?, created_at = ?, published_at = ?
       WHERE id = ?`).run(stale.id, old, old, oldEv.id);
    await db.prepare(
      `INSERT INTO events (id, name, date, venue_id, created_at, published_at)
       VALUES (?, 'Demo', '2027-01-01', 'grand-hall', ?, ?)`)
      .run(DEMO_EVENT_ID, recent, recent);

    const pass = (status: string, price: number | null, at: string, attached: string | null = null) =>
      db.prepare(
        `INSERT INTO event_passes (id, account_id, attached_event_id, status,
           guest_cap, source, price_minor, currency, granted_at)
         VALUES (?, ?, ?, ?, 300, 'manual', ?, 'EGP', ?)`)
        .run(randomUUID(), host.id, attached, status, price, at);
    await pass("active", 49900, recent, ev.id); // paid in window
    await pass("refunded", 49900, recent);     // refunded: not pay
    await pass("active", null, recent);        // free grant: not pay
    await pass("active", 49900, old);          // paid, outside window

    const o = await getOperatorOverview(now);
    expect(o.funnel30d.signups).toBe(1);
    expect(o.funnel30d.creators).toBe(1);
    expect(o.funnel30d.occasionsCreated).toBe(2);
    expect(o.funnel30d.published).toBe(1);
    expect(o.funnel30d.paidPasses).toBe(1);
    expect(o.funnel30d.revenueMinorByCurrency).toEqual({ EGP: 49900 });
    expect(JSON.stringify(o.funnel30d)).not.toContain("Funnel Wedding");
  });
});
