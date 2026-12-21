/**
 * Slice C (market readiness, base a9689b7) — route-level isolation for
 * handlers whose library functions were tested but whose HTTP wrapper
 * (auth, CSRF, cross-account/cross-event scoping) was never imported
 * by any test: halls collection/conflicts/photo, client-label,
 * host walk-in decisions, guest waitlist/opened, keep-apart, seating.
 * Inventory method: every src/app/api/**\/route.ts export cross-checked
 * against test imports (107 route files, 199 methods); these were the
 * highest-risk unimported real handlers (the rest are 405 stubs,
 * already pinned by api-405-json, or flag-OFF staged routes).
 * Also pins backup table-count drift: header claim == BACKUP_TABLES
 * == live schema minus schema_migrations.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession, claimEvent } from "@/lib/host-accounts";
import { createEventWithHostSecret } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { createHall } from "@/features/halls";
import { recordWalkIn } from "@/features/door-rush";
import { generateLayout } from "@/lib/shared/layout-generation";
import { DEFAULT_HALL_SPEC } from "@/lib/shared/venue-parsing";
import { BACKUP_TABLES } from "@/lib/backup";
import { GET as listHallsRoute, POST as createHallRoute } from "@/app/api/halls/route";
import { GET as hallConflictsRoute } from "@/app/api/halls/[id]/conflicts/route";
import { GET as hallPhotoRoute } from "@/app/api/halls/[id]/photo/route";
import { PUT as putClientLabel } from "@/app/api/events/[id]/client-label/route";
import { POST as postWalkinDecision } from "@/app/api/events/[id]/walkins/route";
import { POST as postWaitlist } from "@/app/api/invite/[token]/waitlist/route";
import { POST as postOpened } from "@/app/api/invite/[token]/opened/route";
import {
  GET as getKeepApart, POST as postKeepApart, DELETE as deleteKeepApart,
} from "@/app/api/events/[id]/keep-apart/route";
import { GET as getSeating, POST as postSeating } from "@/app/api/events/[id]/seating/route";
import { makeEvent, useTempDb } from "./setup";

const layout = generateLayout({ ...DEFAULT_HALL_SPEC, roundTables: 2, longTables: 0, vipTables: 0 }).tables;
const theme = {
  bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F",
  gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D",
};
const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
let ip = 1;
const nextIp = () => `198.51.100.${(ip++ % 250) + 1}`;

interface Host { accountId: string; cookie: string; csrf: string }
async function host(): Promise<Host> {
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  const { token, csrfToken } = await createSession(account.id, "test device");
  return { accountId: account.id, cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
}
function req(method: string, url: string, opts: {
  h?: Host; body?: unknown; csrf?: boolean; hostSecret?: string;
} = {}) {
  const full = opts.hostSecret ? `${url}${url.includes("?") ? "&" : "?"}host=${opts.hostSecret}` : url;
  return new NextRequest(full, {
    method,
    headers: {
      "x-vercel-forwarded-for": nextIp(), "x-forwarded-for": nextIp(),
      ...(opts.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(opts.h ? { Cookie: opts.h.cookie } : {}),
      ...(opts.h && opts.csrf !== false ? { "x-csrf-token": opts.h.csrf } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
const idParams = (id: string) => ({ params: Promise.resolve({ id }) });
const tokenParams = (token: string) => ({ params: Promise.resolve({ token }) });

beforeEach(async () => { await useTempDb(); });

describe("halls collection/conflicts/photo routes — owner isolation over HTTP", () => {
  it("anonymous list/create/conflicts/photo are refused; nothing is created", async () => {
    expect((await listHallsRoute(req("GET", "http://localhost/api/halls"))).status).toBe(401);
    const created = await createHallRoute(req("POST", "http://localhost/api/halls", {
      body: { name: "Anon Hall", layout, theme },
    }));
    expect(created.status).toBe(401);
    expect((await hallConflictsRoute(
      req("GET", "http://localhost/api/halls/x/conflicts?date=2027-03-12"), idParams("x"),
    )).status).toBe(401);
    expect((await hallPhotoRoute(
      req("GET", "http://localhost/api/halls/x/photo"), idParams("x"),
    )).status).toBe(401);
    const n = await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM halls`).get() as { n: number };
    expect(Number(n.n)).toBe(0);
  });

  it("owner creates via route; stranger lists empty and gets 404 (not 403) for conflicts+photo", async () => {
    const a = await host(); const b = await host();
    const noCsrf = await createHallRoute(req("POST", "http://localhost/api/halls", {
      h: a, csrf: false, body: { name: "No CSRF", layout, theme },
    }));
    expect(noCsrf.status).toBe(403);
    const res = await createHallRoute(req("POST", "http://localhost/api/halls", {
      h: a, body: { name: "A Hall", layout, theme, photo: PHOTO },
    }));
    expect(res.status).toBe(201);
    const hall = (await res.json()).hall;
    const listB = await (await listHallsRoute(req("GET", "http://localhost/api/halls", { h: b }))).json();
    expect(listB.halls).toEqual([]);
    const listA = await (await listHallsRoute(req("GET", "http://localhost/api/halls", { h: a }))).json();
    expect(listA.halls.map((x: { id: string }) => x.id)).toEqual([hall.id]);
    // Same 404 as a missing hall — existence never leaks cross-account.
    for (const h of [b]) {
      expect((await hallConflictsRoute(
        req("GET", `http://localhost/api/halls/${hall.id}/conflicts?date=2027-03-12`, { h }),
        idParams(hall.id),
      )).status).toBe(404);
      expect((await hallPhotoRoute(
        req("GET", `http://localhost/api/halls/${hall.id}/photo`, { h }), idParams(hall.id),
      )).status).toBe(404);
    }
    expect((await hallConflictsRoute(
      req("GET", `http://localhost/api/halls/${hall.id}/conflicts?date=2027-03-12`, { h: a }),
      idParams(hall.id),
    )).status).toBe(200);
    const photo = await hallPhotoRoute(
      req("GET", `http://localhost/api/halls/${hall.id}/photo`, { h: a }), idParams(hall.id),
    );
    expect(photo.status).toBe(200);
    expect(photo.headers.get("cache-control")).toContain("private");
    expect(photo.headers.get("x-content-type-options")).toBe("nosniff");
    // Bad date is a validation error, never a 500.
    expect((await hallConflictsRoute(
      req("GET", `http://localhost/api/halls/${hall.id}/conflicts?date=nope`, { h: a }),
      idParams(hall.id),
    )).status).toBe(400);
  });

  it("concurrent creates by one owner mint distinct halls (no lost update)", async () => {
    const a = await host();
    const made = await Promise.all(Array.from({ length: 4 }, (_, i) =>
      createHallRoute(req("POST", "http://localhost/api/halls", {
        h: a, body: { name: `Hall ${i}`, layout, theme },
      }))));
    expect(made.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    const ids = await Promise.all(made.map(async (r) => (await r.json()).hall.id));
    expect(new Set(ids).size).toBe(4);
  });
});

describe("client-label route — account-only private tag over HTTP", () => {
  it("anonymous and host-secret-only callers cannot write; stranger 404; owner succeeds; CSRF enforced", async () => {
    const owner = await host(); const stranger = await host();
    const ev = await createEventWithHostSecret({
      name: "Label Night", date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    expect(await claimEvent(ev.event.id, owner.accountId)).toEqual({ outcome: "claimed" });
    const url = `http://localhost/api/events/${ev.event.id}/client-label`;
    const body = { label: "Meridian HR" };
    expect((await putClientLabel(req("PUT", url, { body }), idParams(ev.event.id))).status).toBe(401);
    // The host secret is NOT account identity for this private tag.
    expect((await putClientLabel(
      req("PUT", url, { body, hostSecret: ev.hostSecret }), idParams(ev.event.id),
    )).status).toBe(401);
    expect((await putClientLabel(
      req("PUT", url, { h: stranger, body }), idParams(ev.event.id),
    )).status).toBe(404);
    expect((await putClientLabel(
      req("PUT", url, { h: owner, csrf: false, body }), idParams(ev.event.id),
    )).status).toBe(403);
    const ok = await putClientLabel(req("PUT", url, { h: owner, body }), idParams(ev.event.id));
    expect(ok.status).toBe(200);
    expect((await ok.json()).label).toBe("Meridian HR");
    const tooLong = await putClientLabel(req("PUT", url, {
      h: owner, body: { label: "x".repeat(61) },
    }), idParams(ev.event.id));
    expect(tooLong.status).toBe(400);
  });
});

describe("host walk-in decision route — manage gate + cross-event scope", () => {
  it("anonymous/stranger cannot admit; cross-event guestId never admitted; owner admits once", async () => {
    const evA = await createEventWithHostSecret({
      name: "Door A", date: "2027-03-12T19:00:00", venueId: null,
    } as never);
    const evB = await createEventWithHostSecret({
      name: "Door B", date: "2027-03-12T19:00:00", venueId: null,
    } as never);
    const w = await recordWalkIn(evA.event.id, {
      name: "Pending Pam", partySize: 1, operationId: "ready-c-walk-1",
      scannedAt: "2027-03-12T19:05:00.000Z",
    });
    expect(w.outcome).toBe("pending");
    const urlA = `http://localhost/api/events/${evA.event.id}/walkins`;
    const admit = { action: "admit", guestId: w.guestId };
    expect((await postWalkinDecision(req("POST", urlA, { body: admit }), idParams(evA.event.id))).status)
      .toBeGreaterThanOrEqual(400);
    // Host of event B presenting B's secret against event A: refused.
    expect((await postWalkinDecision(
      req("POST", urlA, { body: admit, hostSecret: evB.hostSecret }), idParams(evA.event.id),
    )).status).toBeGreaterThanOrEqual(400);
    // Host of B deciding A's guest through B's own route: guest is not
    // B's walk-in, so it must not transition.
    const cross = await postWalkinDecision(req("POST",
      `http://localhost/api/events/${evB.event.id}/walkins`,
      { body: admit, hostSecret: evB.hostSecret }), idParams(evB.event.id));
    expect(cross.status).toBe(404);
    let row = await (await getDb()).prepare(`SELECT status FROM guests WHERE id = ?`)
      .get(w.guestId) as { status: string };
    expect(row.status).not.toBe("ARRIVED");
    const ok = await postWalkinDecision(
      req("POST", urlA, { body: admit, hostSecret: evA.hostSecret }), idParams(evA.event.id),
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).outcome).toBe("admitted");
    // Replay is idempotent, never a second check-in row.
    const replay = await postWalkinDecision(
      req("POST", urlA, { body: admit, hostSecret: evA.hostSecret }), idParams(evA.event.id),
    );
    expect(replay.status).toBe(200);
    const n = await (await getDb()).prepare(
      `SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`,
    ).get(w.guestId) as { n: number };
    expect(Number(n.n)).toBe(1);
    row = await (await getDb()).prepare(`SELECT status FROM guests WHERE id = ?`)
      .get(w.guestId) as { status: string };
    expect(row.status).toBe("ARRIVED");
  });
});

describe("guest waitlist + opened routes — token is the only credential", () => {
  it("unknown/malformed tokens record nothing; real token joins once and opens once-counted", async () => {
    const event = await makeEvent("Waitlist Night");
    const [guest] = await saveGuests(event.id, [{ name: "Guest One", partySize: 1 }]);
    expect(guest.token).toBeTruthy();
    // Malformed token: 400. Well-formed but unknown: 404, records nothing.
    expect((await postWaitlist(
      req("POST", "http://localhost/api/invite/nope/waitlist"), tokenParams("nope"),
    )).status).toBe(400);
    const unknown = "unknown-token-1234567890";
    expect((await postWaitlist(
      req("POST", `http://localhost/api/invite/${unknown}/waitlist`), tokenParams(unknown),
    )).status).toBe(404);
    expect((await postOpened(
      req("POST", `http://localhost/api/invite/${unknown}/opened`), tokenParams(unknown),
    )).status).toBe(404);
    const first = await postWaitlist(
      req("POST", `http://localhost/api/invite/${guest.token}/waitlist`), tokenParams(guest.token!),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.waitlistAt).toBeTruthy();
    // Concurrent re-joins converge on the same stamp (idempotent).
    const again = await Promise.all(Array.from({ length: 3 }, () =>
      postWaitlist(req("POST", `http://localhost/api/invite/${guest.token}/waitlist`),
        tokenParams(guest.token!))));
    for (const r of again) {
      expect(r.status).toBe(200);
      expect((await r.json()).waitlistAt).toBe(firstBody.waitlistAt);
    }
    const opened = await postOpened(
      req("POST", `http://localhost/api/invite/${guest.token}/opened`), tokenParams(guest.token!),
    );
    expect(opened.status).toBe(200);
    const row = await (await getDb()).prepare(
      `SELECT link_opened_at, link_open_count FROM guests WHERE id = ?`,
    ).get(guest.id) as { link_opened_at: string | null; link_open_count: number };
    expect(row.link_opened_at).toBeTruthy();
    expect(Number(row.link_open_count)).toBeGreaterThanOrEqual(1);
  });
});

describe("keep-apart + seating routes — host gate over HTTP", () => {
  it("anonymous reads/writes refused; host of another event refused; owner flow works", async () => {
    const evA = await createEventWithHostSecret({
      name: "Seating A", date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    const evB = await createEventWithHostSecret({
      name: "Seating B", date: "2027-03-12T19:00:00", venueId: "grand-hall",
    });
    const [g1, g2] = await saveGuests(evA.event.id, [
      { name: "Guest One", partySize: 1 }, { name: "Guest Two", partySize: 1 },
    ]);
    const ka = `http://localhost/api/events/${evA.event.id}/keep-apart`;
    const seat = `http://localhost/api/events/${evA.event.id}/seating`;
    expect((await getKeepApart(req("GET", ka), idParams(evA.event.id))).status).toBeGreaterThanOrEqual(400);
    expect((await getSeating(req("GET", seat), idParams(evA.event.id))).status).toBeGreaterThanOrEqual(400);
    expect((await postKeepApart(req("POST", ka, {
      body: { guestAId: g1.id, guestBId: g2.id }, hostSecret: evB.hostSecret,
    }), idParams(evA.event.id))).status).toBeGreaterThanOrEqual(400);
    expect((await postSeating(req("POST", seat, {
      body: { guestAId: g1.id, guestBId: g2.id }, hostSecret: evB.hostSecret,
    }), idParams(evA.event.id))).status).toBeGreaterThanOrEqual(400);
    const made = await postKeepApart(req("POST", ka, {
      body: { guestAId: g1.id, guestBId: g2.id }, hostSecret: evA.hostSecret,
    }), idParams(evA.event.id));
    expect(made.status).toBe(201);
    const rule = (await made.json()).rule;
    const listed = await getKeepApart(
      req("GET", ka, { hostSecret: evA.hostSecret }), idParams(evA.event.id),
    );
    expect(listed.status).toBe(200);
    expect((await listed.json()).rules).toHaveLength(1);
    // Cross-event guest ids cannot be paired into this event's rules.
    const [foreign] = await saveGuests(evB.event.id, [{ name: "Foreign", partySize: 1 }]);
    const cross = await postKeepApart(req("POST", ka, {
      body: { guestAId: g1.id, guestBId: foreign.id }, hostSecret: evA.hostSecret,
    }), idParams(evA.event.id));
    expect(cross.status).toBe(400);
    const removed = await deleteKeepApart(req("DELETE",
      `${ka}?ruleId=${rule.id}`, { hostSecret: evA.hostSecret }), idParams(evA.event.id));
    expect(removed.status).toBe(200);
    expect((await deleteKeepApart(req("DELETE",
      `${ka}?ruleId=${rule.id}`, { hostSecret: evA.hostSecret }), idParams(evA.event.id))).status).toBe(404);
  });
});

describe("backup table-count drift pin", () => {
  it("header claim == BACKUP_TABLES == live schema minus schema_migrations, no duplicates", async () => {
    expect(new Set(BACKUP_TABLES).size).toBe(BACKUP_TABLES.length);
    const src = fs.readFileSync("src/lib/backup.ts", "utf8");
    const claim = src.match(/BACKED UP \((\d+) tables/);
    expect(claim, "backup.ts header must state the table count").toBeTruthy();
    expect(Number(claim![1])).toBe(BACKUP_TABLES.length);
    const db = await getDb();
    const live = (await db.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
    ).all() as unknown as { name: string }[]).map((r) => r.name).sort();
    expect(live).toEqual([...BACKUP_TABLES, "schema_migrations"].sort());
  });
});

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

describe("robots + sitemap — private surfaces never indexed", () => {
  it("disallows invite/door/host/operator/api; sitemap lists public pages only", () => {
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    for (const p of ["/api/", "/invite/", "/door", "/checkin", "/events/", "/home", "/operator"]) {
      expect(rules.disallow).toContain(p);
    }
    expect(String(r.sitemap)).toMatch(/\/sitemap\.xml$/);
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    // Agentic3-c + agentic5-c: the solution pages and the
    // Egyptian occasion pages join the public face; every
    // private surface above stays disallowed and unlisted.
    // Transform6: one sitemap entry per language URL, Arabic first.
    const publicPaths = [
      "/", "/help", "/privacy", "/pricing", "/templates", "/docs",
      "/solutions", "/solutions/weddings", "/solutions/companies",
      "/solutions/conferences", "/solutions/venues",
      "/solutions/egypt", "/solutions/egypt/engagement",
      "/solutions/egypt/katb-kitab", "/solutions/egypt/henna",
    ];
    expect(urls).toEqual(
      publicPaths.flatMap((path) =>
        ["ar", "en"].map((lang) => (path === "/" ? `/${lang}` : `/${lang}${path}`)),
      ),
    );
    expect(rules.disallow).not.toContain("/templates");
    expect(rules.disallow).not.toContain("/docs");
  });
});
