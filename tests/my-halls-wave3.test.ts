/**
 * Wave 3 Slice 3 — My halls home (atlas W3-03/W3-04, audit T3/T4).
 * Checks first: versioned hall asset, setup pinning (editing a hall
 * never moves a booked guest), per-account isolation, photo
 * hash-reference (never copied per event), calendar warn-not-block,
 * one-tap client night, standalone hall building, concurrency.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { getDict } from "@/lib/i18n";
import { generateLayout } from "@/lib/shared/layout-generation";
import { DEFAULT_HALL_SPEC } from "@/lib/shared/venue-parsing";
import {
  addHallSetup,
  addSetupVersion,
  createHall,
  getHall,
  hallConflicts,
  listHalls,
  saveHallFromEvent,
} from "@/features/halls";
import { POST as createHallEvent } from "@/app/api/halls/[id]/events/route";
import { GET as getHallRoute } from "@/app/api/halls/[id]/route";
import HomeHalls from "@/app/home/HomeHalls";
import { makeEvent, useTempDb } from "./setup";

Object.assign(globalThis, { React });
const layout = generateLayout({ ...DEFAULT_HALL_SPEC, roundTables: 4, longTables: 0, vipTables: 1 }).tables;
const layout2 = generateLayout({ ...DEFAULT_HALL_SPEC, roundTables: 6, longTables: 0, vipTables: 1 }).tables;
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
function req(url: string, h: Host, body?: unknown) {
  return new NextRequest(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "x-vercel-forwarded-for": nextIp(), "x-forwarded-for": nextIp(),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      Cookie: h.cookie, "x-csrf-token": h.csrf,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function count(sql: string, ...args: unknown[]): Promise<number> {
  const r = await (await getDb()).prepare(sql).get(...args);
  return Number(r?.n ?? 0);
}
const future = (days: number) =>
  new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10) + "T19:00:00";

beforeEach(async () => { await useTempDb(); });

describe("hall as versioned owned asset", () => {
  it("creates standalone (no event first) with setup v1 + computed capacity", async () => {
    const h = await host();
    const hall = await createHall(h.accountId, {
      name: "Nile Hall", nameAr: "قاعة النيل", city: "Cairo",
      photo: PHOTO, layout, theme, setupName: "Dinner",
    });
    expect(hall.setups).toHaveLength(1);
    expect(hall.setups[0].latestVersion.versionNo).toBe(1);
    expect(hall.capacity).toBe(layout.reduce((n, t) => n + t.seats, 0));
    expect(hall.photoUrl).toContain(`/api/halls/${hall.id}/photo?v=`);
    expect(await count(`SELECT COUNT(*) AS n FROM events`)).toBe(0);
  });

  it("isolation: another account lists nothing and reads 404", async () => {
    const a = await host(); const b = await host();
    const hall = await createHall(a.accountId, { name: "A Hall", layout, theme });
    expect(await listHalls(b.accountId)).toEqual([]);
    expect(await getHall(b.accountId, hall.id)).toBeNull();
    const res = await getHallRoute(req(`http://localhost/api/halls/${hall.id}`, b), {
      params: Promise.resolve({ id: hall.id }),
    });
    expect(res.status).toBe(404);
    expect((await listHalls(a.accountId)).map((x) => x.id)).toEqual([hall.id]);
  });

  it("editing creates a new version; old version stays readable", async () => {
    const h = await host();
    const hall = await createHall(h.accountId, { name: "Nile", layout, theme });
    const v2 = await addSetupVersion(h.accountId, hall.id, hall.setups[0].id, { layout: layout2, theme });
    expect(v2?.versionNo).toBe(2);
    const again = await getHall(h.accountId, hall.id);
    expect(again?.setups[0].versions.map((v) => v.versionNo)).toEqual([1, 2]);
    expect(again?.capacity).toBe(layout2.reduce((n, t) => n + t.seats, 0));
  });

  it("concurrent edits get distinct sequential version numbers", async () => {
    const h = await host();
    const hall = await createHall(h.accountId, { name: "Nile", layout, theme });
    const made = await Promise.all(
      Array.from({ length: 6 }, () =>
        addSetupVersion(h.accountId, hall.id, hall.setups[0].id, { layout, theme })),
    );
    expect(made.map((v) => v?.versionNo).sort((x, y) => (x ?? 0) - (y ?? 0))).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it("a second setup is its own variant with its own versions", async () => {
    const h = await host();
    const hall = await createHall(h.accountId, { name: "Nile", layout, theme, setupName: "Dinner" });
    const standing = await addHallSetup(h.accountId, hall.id, { name: "Standing", layout: layout2, theme });
    expect(standing?.latestVersion.versionNo).toBe(1);
    expect((await getHall(h.accountId, hall.id))?.setups).toHaveLength(2);
  });
});

describe("one-tap client night + pinning + calendar", () => {
  async function hallWithEvent(h: Host, date: string, key = randomUUID()) {
    const hall = await createHall(h.accountId, {
      name: "Nile Hall", photo: PHOTO, layout, theme,
      defaults: { mealOptions: ["Meat dish"], mealOptionsAr: ["طبق لحم"], doorMode: "qr", linkMode: "private" },
    });
    const res = await createHallEvent(
      req(`http://localhost/api/halls/${hall.id}/events`, h, {
        name: "Sara and Omar", date, idempotencyKey: key,
      }),
      { params: Promise.resolve({ id: hall.id }) },
    );
    return { hall, res, body: await res.json() };
  }

  it("creates a pinned event in one tap with hall defaults", async () => {
    const h = await host();
    const { hall, res, body } = await hallWithEvent(h, future(30));
    expect(res.status).toBe(201);
    expect(body.hostSecret).toBeTruthy();
    expect(body.warnings).toEqual([]);
    const row = await (await getDb()).prepare(
      `SELECT hall_id, hall_setup_version_id, meal_options, owner_account_id FROM events WHERE id = ?`,
    ).get(body.event.id);
    expect(row?.hall_id).toBe(hall.id);
    expect(row?.hall_setup_version_id).toBe(hall.setups[0].latestVersion.id);
    expect(JSON.parse(String(row?.meal_options))).toEqual(["Meat dish"]);
    expect(row?.owner_account_id).toBe(h.accountId);
  });

  it("editing the hall after booking never moves the event's tables", async () => {
    const h = await host();
    const { hall, body } = await hallWithEvent(h, future(30));
    const before = await count(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`, body.event.id);
    await addSetupVersion(h.accountId, hall.id, hall.setups[0].id, { layout: layout2, theme });
    const after = await count(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`, body.event.id);
    expect(after).toBe(before);
    expect(before).toBe(layout.length);
    const row = await (await getDb()).prepare(
      `SELECT hall_setup_version_id FROM events WHERE id = ?`).get(body.event.id);
    expect(row?.hall_setup_version_id).toBe(hall.setups[0].latestVersion.id);
  });

  it("same-date conflict warns BY NAME and never blocks creation", async () => {
    const h = await host();
    const date = future(40);
    const { hall } = await hallWithEvent(h, date);
    const conflicts = await hallConflicts(h.accountId, hall.id, date);
    expect(conflicts.map((c) => c.name)).toEqual(["Sara and Omar"]);
    const res = await createHallEvent(
      req(`http://localhost/api/halls/${hall.id}/events`, h, {
        name: "Second Night", date, idempotencyKey: randomUUID(),
      }),
      { params: Promise.resolve({ id: hall.id }) },
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0].name).toBe("Sara and Omar");
  });

  it("double-tap with one idempotency key creates exactly one event", async () => {
    const h = await host();
    const hall = await createHall(h.accountId, { name: "Nile", layout, theme });
    const key = randomUUID();
    const call = () => createHallEvent(
      req(`http://localhost/api/halls/${hall.id}/events`, h, {
        name: "One Night", date: future(50), idempotencyKey: key,
      }),
      { params: Promise.resolve({ id: hall.id }) },
    );
    const [r1, r2] = await Promise.all([call(), call()]);
    const [b1, b2] = [await r1.json(), await r2.json()];
    expect(b1.event.id).toBe(b2.event.id);
    expect(await count(`SELECT COUNT(*) AS n FROM events WHERE hall_id = ?`, hall.id)).toBe(1);
  });

  it("photo is hash-linked: reuse across events adds no photo rows", async () => {
    const h = await host();
    const { hall } = await hallWithEvent(h, future(30));
    await createHallEvent(
      req(`http://localhost/api/halls/${hall.id}/events`, h, {
        name: "Again", date: future(60), idempotencyKey: randomUUID(),
      }),
      { params: Promise.resolve({ id: hall.id }) },
    );
    expect(await count(`SELECT COUNT(*) AS n FROM hall_photos`)).toBe(1);
    // The venue row the events share carries the photo once, not per event.
    expect(await count(
      `SELECT COUNT(*) AS n FROM venues WHERE photo = ?`, PHOTO)).toBe(1);
    // Same photo saved into a second hall still one stored copy.
    await createHall(h.accountId, { name: "Twin Hall", photo: PHOTO, layout, theme });
    expect(await count(`SELECT COUNT(*) AS n FROM hall_photos`)).toBe(1);
  });

  it("past nights + next night are counted from pinned events", async () => {
    const h = await host();
    const { hall, body } = await hallWithEvent(h, future(5));
    // Time passes: the night becomes a past night.
    await (await getDb()).prepare(`UPDATE events SET date = ? WHERE id = ?`)
      .run(future(-10), body.event.id);
    await createHallEvent(
      req(`http://localhost/api/halls/${hall.id}/events`, h, {
        name: "Next Night", date: future(20), idempotencyKey: randomUUID(),
      }),
      { params: Promise.resolve({ id: hall.id }) },
    );
    const [summary] = await listHalls(h.accountId);
    expect(summary.id).toBe(hall.id);
    expect(summary.pastNights).toBe(1);
    expect(summary.nextNight?.name).toBe("Next Night");
  });

  it("one-tap clientLabel lands owner-scoped (Slice 4 seam, union merge)", async () => {
    const h = await host();
    const hall = await createHall(h.accountId, { name: "Label Hall", layout, theme });
    const res = await createHallEvent(
      req(`http://localhost/api/halls/${hall.id}/events`, h, {
        name: "Client Night", date: future(30), idempotencyKey: randomUUID(),
        clientLabel: "Meridian HR",
      }),
      { params: Promise.resolve({ id: hall.id }) },
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    const row = await (await getDb()).prepare(
      `SELECT label, owner_account_id FROM event_client_labels WHERE event_id = ?`,
    ).get(body.event.id);
    expect(row?.label).toBe("Meridian HR");
    expect(row?.owner_account_id).toBe(h.accountId);
    expect(JSON.stringify(body.event)).not.toContain("Meridian HR");
  });

  it("another account cannot start an event in my hall (404)", async () => {
    const a = await host(); const b = await host();
    const hall = await createHall(a.accountId, { name: "A Hall", layout, theme });
    const res = await createHallEvent(
      req(`http://localhost/api/halls/${hall.id}/events`, b, {
        name: "Intruder", date: future(30), idempotencyKey: randomUUID(),
      }),
      { params: Promise.resolve({ id: hall.id }) },
    );
    expect(res.status).toBe(404);
    expect(await count(`SELECT COUNT(*) AS n FROM events`)).toBe(0);
  });
});

describe("save from event + home gallery", () => {
  it("saves an event's hall as an owned asset", async () => {
    const h = await host();
    const event = await makeEvent("Company Dinner");
    const hall = await saveHallFromEvent(h.accountId, event.id, "Grand Saved");
    expect(hall.name).toBe("Grand Saved");
    expect(hall.capacity).toBeGreaterThan(0);
    expect((await listHalls(h.accountId)).map((x) => x.id)).toEqual([hall.id]);
  });

  it("hall card shows photo, capacity, setups, past nights (EN+AR)", async () => {
    const h = await host();
    const hall = await createHall(h.accountId, {
      name: "Nile Hall", nameAr: "قاعة النيل", photo: PHOTO, layout, theme,
    });
    const summaries = await listHalls(h.accountId);
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      const html = renderToStaticMarkup(
        React.createElement(HomeHalls, { dict, lang, halls: summaries }),
      );
      expect(html).toContain(dict.homeHallsTitle);
      expect(html).toContain(lang === "ar" ? "قاعة النيل" : "Nile Hall");
      expect(html).toContain(String(hall.capacity));
      expect(html).toContain(`/api/halls/${hall.id}/photo`);
      expect(html).toContain(dict.homeHallNewEvent);
      expect(html).not.toMatch(/price|subscription|paywall/i);
    }
  });

  it("empty state teaches and links the standalone builder", () => {
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      const html = renderToStaticMarkup(
        React.createElement(HomeHalls, { dict, lang, halls: [] }),
      );
      expect(html).toContain('href="/halls/new"');
    }
  });
});

describe("listHalls cost (operating-cost card)", () => {
  it("batches setups/versions/nights: statement count does not grow per hall, output unchanged", async () => {
    const h = await host();
    const a = await createHall(h.accountId, { name: "A", layout, theme });
    await addHallSetup(h.accountId, a.id, { name: "Standing", layout: layout2, theme });
    await createHall(h.accountId, { name: "B", layout, theme });
    await createHall(h.accountId, { name: "C", layout, theme });
    // Characterisation: list output equals per-hall getHall output.
    const listed = await listHalls(h.accountId);
    expect(listed).toHaveLength(3);
    for (const s of listed) {
      expect(s).toEqual(await getHall(h.accountId, s.id));
    }
    // Cost: count prepared statements for one listHalls call.
    // Before batching this was 1 + H*(2 + setups) = 11 for 3 halls
    // (4 setups); batched it is 4 regardless of hall/setup count.
    const db = await getDb();
    const original = db.prepare.bind(db);
    let statements = 0;
    db.prepare = (sql: string) => { statements += 1; return original(sql); };
    try {
      expect(await listHalls(h.accountId)).toEqual(listed);
    } finally {
      db.prepare = original;
    }
    expect(statements).toBeLessThanOrEqual(4);
  });
});
