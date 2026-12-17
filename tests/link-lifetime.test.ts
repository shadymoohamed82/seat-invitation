/**
 * Link-lifetime enforcement (market2 slice A) — checks first.
 * Persona-true view vs reply vs door, grandfathered existing
 * events, flag off/shadow/enforce, boundary dates, audit dedupe,
 * IDOR unchanged (gate answers only about the named event).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getDb } from "@/lib/db";
import { createEvent } from "@/features/events";
import { ensureVenues } from "@/features/seating";
import {
  evaluateLinkLifetime,
  gateLinkLifetime,
} from "@/features/access";
import {
  doorClosesAt,
  linkClosesAt,
  linkLifetimeFor,
  repliesCloseAt,
} from "@/lib/shared/self-serve-journey";
import { linkLifetimeMode } from "@/lib/shared/link-lifetime-mode";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { useTempDb } from "./setup";

const DAY = 24 * 60 * 60 * 1000;
const EVENT_DATE = "2027-03-12T19:00:00.000Z";
const at = (ms: number) => new Date(new Date(EVENT_DATE).getTime() + ms);

async function makeTyped(eventType: string, date = EVENT_DATE) {
  await ensureVenues();
  return createEvent({ name: "T", date, venueId: "grand-hall", eventType } as never);
}
async function grandfather(eventId: string) {
  await (await getDb())
    .prepare(`UPDATE events SET link_lifetime_grandfathered = 1 WHERE id = ?`)
    .run(eventId);
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.LINK_LIFETIME_MODE;
});
afterEach(() => delete process.env.LINK_LIFETIME_MODE);

describe("persona matrix (pure policy)", () => {
  it("keepsake family never auto-closes view", () => {
    for (const t of ["wedding", "engagement", "katb-kitab", "henna"]) {
      expect(linkLifetimeFor(t), t).toBe("keepsake");
      expect(linkClosesAt(EVENT_DATE, t)).toBeNull();
    }
  });
  it("birthday/graduation/baby-shower close view after ~1 year", () => {
    for (const t of ["birthday", "graduation", "baby-shower"]) {
      expect(linkLifetimeFor(t), t).toBe("closes-365");
      expect(linkClosesAt(EVENT_DATE, t)?.getTime()).toBe(at(365 * DAY).getTime());
    }
  });
  it("company/conference close view 30 days after", () => {
    for (const t of ["annual-dinner", "conference"]) {
      expect(linkLifetimeFor(t), t).toBe("closes-30");
      expect(linkClosesAt(EVENT_DATE, t)?.getTime()).toBe(at(30 * DAY).getTime());
    }
  });
  it("standing/open/custom/unknown/null stay host-controlled", () => {
    for (const t of ["standing-reception", "open-house", "custom", "nope", null, undefined]) {
      expect(linkLifetimeFor(t), String(t)).toBe("host-controlled");
      expect(linkClosesAt(EVENT_DATE, t)).toBeNull();
    }
  });
  it("replies and door close the day after, for every persona", () => {
    for (const t of ["wedding", "conference", "custom", null]) {
      expect(repliesCloseAt(EVENT_DATE, t)?.getTime()).toBe(at(DAY).getTime());
      expect(doorClosesAt(EVENT_DATE)?.getTime()).toBe(at(DAY).getTime());
    }
    expect(repliesCloseAt("not-a-date", "wedding")).toBeNull();
    expect(doorClosesAt("not-a-date")).toBeNull();
    expect(linkClosesAt("not-a-date", "conference")).toBeNull();
  });
  it("flag: unset defaults enforce, explicit off/shadow honored, typo is off", () => {
    expect(linkLifetimeMode({})).toBe("enforce");
    expect(linkLifetimeMode({ LINK_LIFETIME_MODE: "off" })).toBe("off");
    expect(linkLifetimeMode({ LINK_LIFETIME_MODE: "shadow" })).toBe("shadow");
    expect(linkLifetimeMode({ LINK_LIFETIME_MODE: "enforce" })).toBe("enforce");
    expect(linkLifetimeMode({ LINK_LIFETIME_MODE: "ENFORCE" })).toBe("off");
    expect(linkLifetimeMode({ LINK_LIFETIME_MODE: "on" })).toBe("off");
  });
});

describe("enforcement gate", () => {
  it("new events are not grandfathered; migration default grandfathers old rows", async () => {
    const ev = await makeTyped("conference");
    const row = await (await getDb())
      .prepare(`SELECT link_lifetime_grandfathered AS g FROM events WHERE id = ?`)
      .get(ev.id);
    expect(row?.g).toBe(0);
    const sql = readFileSync("migrations/037-link-lifetime.sql", "utf8");
    expect(sql).toMatch(/DEFAULT 1/);
  });

  it("flag off: nothing blocks, even long after close", async () => {
    process.env.LINK_LIFETIME_MODE = "off";
    const ev = await makeTyped("conference");
    for (const action of ["guest_view", "guest_reply", "door"] as const) {
      expect(await gateLinkLifetime({ eventId: ev.id, action, now: at(400 * DAY) })).toBeNull();
    }
  });

  it("shadow: evaluates would-block, blocks nothing", async () => {
    process.env.LINK_LIFETIME_MODE = "shadow";
    const ev = await makeTyped("conference");
    const d = await evaluateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(31 * DAY) });
    expect(d.allowed).toBe(false);
    expect(await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(31 * DAY) })).toBeNull();
  });

  it("enforce boundaries: view open at close-1ms, closed at close", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    const ev = await makeTyped("annual-dinner");
    expect(await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(30 * DAY - 1) })).toBeNull();
    const blocked = await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(30 * DAY) });
    expect(blocked?.status).toBe(410);
    expect((await blocked!.json()).code).toBe("LINK_CLOSED");
  });

  it("keepsake view lives forever but replies close after the day", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    const ev = await makeTyped("wedding");
    expect(await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(3650 * DAY) })).toBeNull();
    expect(await gateLinkLifetime({ eventId: ev.id, action: "guest_reply", now: at(DAY - 1) })).toBeNull();
    const blocked = await gateLinkLifetime({ eventId: ev.id, action: "guest_reply", now: at(DAY) });
    expect(blocked?.status).toBe(409);
    expect((await blocked!.json()).code).toBe("REPLIES_CLOSED");
  });

  it("door dies next day with EVENT_FINISHED; birthday view at 365d", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    const ev = await makeTyped("birthday");
    expect(await gateLinkLifetime({ eventId: ev.id, action: "door", now: at(DAY - 1) })).toBeNull();
    const door = await gateLinkLifetime({ eventId: ev.id, action: "door", now: at(DAY) });
    expect((await door!.json()).code).toBe("EVENT_FINISHED");
    expect(await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(365 * DAY - 1) })).toBeNull();
    expect((await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(365 * DAY) }))?.status).toBe(410);
  });

  it("grandfathered existing event is never suddenly locked out", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    const ev = await makeTyped("conference");
    await grandfather(ev.id);
    for (const action of ["guest_view", "guest_reply", "door"] as const) {
      expect(await gateLinkLifetime({ eventId: ev.id, action, now: at(4000 * DAY) }), action).toBeNull();
    }
    const d = await evaluateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(4000 * DAY) });
    expect(d.reason).toBe("grandfathered");
  });

  it("demo and missing events are not gated here (IDOR surface unchanged)", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    expect(await gateLinkLifetime({ eventId: "demo-meridian-labs-annual-dinner", action: "guest_view", now: at(4000 * DAY) })).toBeNull();
    expect(await gateLinkLifetime({ eventId: "no-such-event", action: "guest_view", now: at(4000 * DAY) })).toBeNull();
  });

  it("host-controlled view never auto-closes; reply still closes after day", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    const ev = await makeTyped("custom");
    expect(await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(4000 * DAY) })).toBeNull();
    expect((await gateLinkLifetime({ eventId: ev.id, action: "guest_reply", now: at(2 * DAY) }))?.status).toBe(409);
  });

  it("enforce block is audited once per event+action per day, no secrets", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    const ev = await makeTyped("conference");
    await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(31 * DAY) });
    await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(31 * DAY) });
    const rows = await (await getDb())
      .prepare(`SELECT action, actor, detail FROM audit_log WHERE event_id = ? AND action = 'link_lifetime_blocked'`)
      .all(ev.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].actor).toBe("system");
    expect(rows[0].detail).toBe("guest_view");
  });

  it("bad event date never blocks (fail toward the live night)", async () => {
    process.env.LINK_LIFETIME_MODE = "enforce";
    const ev = await makeTyped("conference");
    await (await getDb()).prepare(`UPDATE events SET date = 'garbage' WHERE id = ?`).run(ev.id);
    expect(await gateLinkLifetime({ eventId: ev.id, action: "guest_view", now: at(4000 * DAY) })).toBeNull();
  });
});

describe("copy + wiring", () => {
  it("EN/AR lifetime copy pure, no price/lock words for guests", () => {
    for (const key of ["journeyLifetimeKeepsake", "journeyLifetimeYear", "journeyLifetimeCloses"] as const) {
      expect(en[key].length, key).toBeGreaterThan(10);
      expect(ar[key], key).not.toMatch(/[A-Za-z]/);
      expect(en[key], key).not.toMatch(/\$\d|pass\b|lock/i);
    }
    expect(en.journeyLifetimeYear).toMatch(/year/i);
    expect(en.errLinkClosedTitle).not.toMatch(/price|pass|lock|pay/i);
    expect(ar.errLinkClosedTitle).not.toMatch(/[A-Za-z]/);
    expect(ar.errRepliesClosedTitle).not.toMatch(/[A-Za-z]/);
  });
  it("guest reply, view and door routes call the gate", () => {
    const wiring: Record<string, string> = {
      "src/app/api/invite/[token]/route.ts": "guest_view",
      "src/app/api/invite/[token]/confirm/route.ts": "guest_reply",
      "src/app/api/invite/[token]/hold/route.ts": "guest_reply",
      "src/app/api/invite/[token]/change/route.ts": "guest_reply",
      "src/app/api/invite/[token]/decline/route.ts": "guest_reply",
      "src/app/api/invite/general/[eventId]/route.ts": "guest_reply",
      "src/app/api/events/[id]/public/route.ts": "guest_view",
      "src/app/api/checkin/route.ts": "door",
      "src/app/api/checkin/manual/route.ts": "door",
      "src/app/api/checkin/walkin/route.ts": "door",
      "src/app/api/checkin/guests/route.ts": "door",
    };
    for (const [p, action] of Object.entries(wiring)) {
      const src = readFileSync(p, "utf8");
      expect(src, p).toContain("gateLinkLifetime");
      expect(src, p).toContain(`"${action}"`);
    }
  });
});
