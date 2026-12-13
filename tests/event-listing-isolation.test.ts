/**
 * ATLAS W2-04 — kill the unscoped listEvents() + DF-88 residue path.
 *
 * The unscoped listing (every event, any caller who imports the
 * shared leaf) is deleted, not merely kept off the public index:
 *   - no `listEvents(` call or export survives anywhere in src/ or
 *     scripts/ (comments masked — history may still name it);
 *   - the shared core (listEventsWhere) refuses an empty/tautology
 *     scope, so an unscoped listing cannot be re-created by passing
 *     "" or "WHERE 1=1";
 *   - the public front door (src/app/page.tsx) asks for the scoped
 *     anonymous list (demo only), never the whole table;
 *   - cross-host isolation holds at the listing AND at the event
 *     detail route (the map is public by design for guests; host
 *     extras — guests, stats, rules, deputy — never cross hosts);
 *   - DF-88 (orphan scratch event b0667b83…, host secret lost, 0
 *     guests/no hall, invisible anonymous) gets the codebase's own
 *     orphan path: a NEW numbered migration (024) by exact id,
 *     guarded to unowned rows only. This test runs that migration
 *     against a scratch pg-mem database ONLY — no live data is
 *     touched by this slice; migrations run explicitly
 *     (npm run db:migrate), never at request time.
 *
 * Protected ids (demo, Shady's event, the two foreign events) are
 * seeded alongside the orphan and must survive the migration.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { __setDbForTests, closeDb, getDb, row } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import {
  createEventWithHostSecret,
  DEMO_EVENT_ID,
  ensureDemoSeeded,
  getDeletedEvent,
  getEvent,
  listVisibleEvents,
} from "@/features/events";
import { claimEvent, createAccount, createSession } from "@/lib/host-accounts";
import { splitSql } from "@/lib/migrations";
import { saveGuests } from "@/features/guests";
import { GET as getEventRoute } from "@/app/api/events/[id]/route";

const PASSWORD = "correct-horse-battery-staple";
const DF88_ID = "b0667b83-7013-4d94-aacc-ca4732338935";
const SHADY_EVENT_ID = "83581d90-a4b0-488c-aacb-6af1fe345454";
const FOREIGN_IDS = [
  "12ee962d-95fb-4043-9aa6-8048ec13b441",
  "6e463341-7ed8-4537-a7f0-871d0605e0bc",
];
const MIGRATION_024 = path.join(
  process.cwd(),
  "migrations",
  "026-orphan-df88-scratch.sql",
);

function maskComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("W2-04 static: no unscoped listing survives", () => {
  it("no listEvents( call/export in src/ or scripts/ (comments masked)", () => {
    const files = [
      ...walk(path.join(process.cwd(), "src")),
      ...walk(path.join(process.cwd(), "scripts")),
    ];
    const offenders = files.filter((f) =>
      /\blistEvents\s*\(/.test(maskComments(fs.readFileSync(f, "utf8"))),
    );
    expect(offenders).toEqual([]);
  });

  it("listEventsWhere has exactly one caller: the scoped listing", () => {
    const files = [
      ...walk(path.join(process.cwd(), "src")),
      ...walk(path.join(process.cwd(), "scripts")),
    ];
    const callers = files
      .filter((f) => !f.endsWith(path.join("shared", "event-listing.ts")))
      .filter((f) =>
        /\blistEventsWhere\s*\(/.test(maskComments(fs.readFileSync(f, "utf8"))),
      )
      .map((f) => path.relative(process.cwd(), f));
    expect(callers).toEqual(["src/features/events/listing.ts"]);
  });

  it("the public front door uses the scoped anonymous list (demo only)", () => {
    const page = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "page.tsx"),
      "utf8",
    );
    expect(page).toContain("listVisibleEvents(null)");
    expect(maskComments(page)).not.toMatch(/\blistEvents\s*\(/);
  });

  it("the shared core refuses an empty or tautology scope", async () => {
    const { listEventsWhere } = await import("@/lib/shared/event-listing");
    await expect(listEventsWhere("", [])).rejects.toThrow(/scope/i);
    await expect(listEventsWhere("WHERE 1=1", [])).rejects.toThrow(/scope/i);
    await expect(listEventsWhere("WHERE id = ?", [])).rejects.toThrow(/scope/i);
  });
});

describe("W2-04 isolation + DF-88 migration (scratch pg-mem only)", () => {
  let accountAId: string;
  let tokenA: string;
  let tokenB: string;
  let eventAId: string;
  let eventBId: string;

  beforeAll(async () => {
    await __setDbForTests(await createPgMemAdapter());
    await ensureDemoSeeded();
    const { account: accountA } = await createAccount("w204-a@example.com", PASSWORD);
    const { account: accountB } = await createAccount("w204-b@example.com", PASSWORD);
    accountAId = accountA.id;
    tokenA = (await createSession(accountA.id)).token;
    tokenB = (await createSession(accountB.id)).token;

    const evA = await createEventWithHostSecret({
      name: "W2-04 owned by A",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    eventAId = evA.event.id;
    expect(await claimEvent(eventAId, accountA.id)).toEqual({ outcome: "claimed" });
    await saveGuests(eventAId, [{ name: "A Guest", partySize: 1 }]);

    const evB = await createEventWithHostSecret({
      name: "W2-04 owned by B",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    eventBId = evB.event.id;
    expect(await claimEvent(eventBId, accountB.id)).toEqual({ outcome: "claimed" });

    // The DF-88 orphan shape: exact id, unowned, no hall, plus one
    // guest row so the migration's child deletes + invite tombstone
    // are exercised (live DF-88 has 0 guests; the path must still
    // mirror deleteEvent for any residue).
    await createEventWithHostSecret({
      id: DF88_ID,
      name: "DF-88 scratch orphan",
      date: "2027-03-12T19:00:00",
      venueId: null,
    });
    await saveGuests(DF88_ID, [{ name: "Residue Guest", partySize: 1 }]);

    // Protected neighbours: Shady's event + the two foreign events.
    for (const id of [SHADY_EVENT_ID, ...FOREIGN_IDS]) {
      await createEventWithHostSecret({
        id,
        name: `Protected ${id.slice(0, 8)}`,
        date: "2027-03-12T19:00:00",
        venueId: null,
      });
    }
  });

  afterAll(async () => {
    await closeDb();
  });

  it("anonymous listing is the demo only — orphan and protected events invisible", async () => {
    const ids = (await listVisibleEvents(null)).map((e) => e.id);
    expect(ids).toEqual([DEMO_EVENT_ID]);
  });

  it("cross-host listing is impossible; the orphan lists for nobody", async () => {
    const idsA = (await listVisibleEvents(accountAId)).map((e) => e.id);
    expect(idsA).toContain(DEMO_EVENT_ID);
    expect(idsA).toContain(eventAId);
    expect(idsA).not.toContain(eventBId);
    expect(idsA).not.toContain(DF88_ID);
    expect(idsA).not.toContain(SHADY_EVENT_ID);
    for (const id of FOREIGN_IDS) expect(idsA).not.toContain(id);
  });

  it("cross-host detail: host extras never cross (map stays public for guests)", async () => {
    const asB = await getEventRoute(
      new NextRequest(`http://localhost/api/events/${eventAId}`, {
        headers: { Cookie: `si_session=${tokenB}`, "x-forwarded-for": "203.0.113.201" },
      }),
      { params: Promise.resolve({ id: eventAId }) },
    );
    expect(asB.status).toBe(200);
    const bodyB = await asB.json();
    expect(bodyB.host).toBe(false);
    expect(bodyB.guests).toEqual([]);
    expect(bodyB.stats).toBeNull();
    expect(bodyB.keepApart).toEqual([]);
    expect(bodyB.deputy).toBeNull();

    const asA = await getEventRoute(
      new NextRequest(`http://localhost/api/events/${eventAId}`, {
        headers: { Cookie: `si_session=${tokenA}`, "x-forwarded-for": "203.0.113.202" },
      }),
      { params: Promise.resolve({ id: eventAId }) },
    );
    const bodyA = await asA.json();
    expect(bodyA.host).toBe(true);
    expect(bodyA.guests).toHaveLength(1);
  });

  it("migration 024 exists, names DF-88, and deletes only the unowned orphan", async () => {
    expect(fs.existsSync(MIGRATION_024)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_024, "utf8");
    expect(sql).toContain(DF88_ID);
    expect(sql).toContain("DF-88");
    // The protected ids are never named as targets.
    expect(sql).not.toContain(SHADY_EVENT_ID);
    for (const id of FOREIGN_IDS) expect(sql).not.toContain(id);
    expect(sql).not.toContain(DEMO_EVENT_ID);

    const db = await getDb();
    const runMigration = async () => {
      for (const stmt of splitSql(sql)) {
        await db.prepare(stmt).run();
      }
    };

    // Guard: while the orphan id is OWNED, the migration is a no-op.
    expect(await claimEvent(DF88_ID, accountAId)).toEqual({ outcome: "claimed" });
    await runMigration();
    expect(await getEvent(DF88_ID)).toBeDefined();

    // Unowned again (the live DF-88 state): the residue path closes.
    await db
      .prepare(`UPDATE events SET owner_account_id = NULL WHERE id = ?`)
      .run(DF88_ID);
    await runMigration();
    expect(await getEvent(DF88_ID)).toBeUndefined();
    const tombstone = await getDeletedEvent(DF88_ID);
    expect(tombstone?.eventName).toBe("DF-88 scratch orphan");
    const guestLeft = row<{ n: number }>(
      await db
        .prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`)
        .get(DF88_ID),
    );
    expect(Number(guestLeft?.n)).toBe(0);

    // Protected neighbours untouched; second run is a no-op.
    for (const id of [DEMO_EVENT_ID, SHADY_EVENT_ID, ...FOREIGN_IDS, eventAId, eventBId]) {
      expect(await getEvent(id), id).toBeDefined();
    }
    await runMigration();
    for (const id of [DEMO_EVENT_ID, SHADY_EVENT_ID, ...FOREIGN_IDS]) {
      expect(await getEvent(id), id).toBeDefined();
    }
  });
});
