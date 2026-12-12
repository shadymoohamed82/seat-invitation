/**
 * Event-creation atomicity (P1-8, Wave 5 Worker E) — SQLite path.
 *
 * REGRESSION: POST /api/events created its rows in separate steps —
 * custom venue, then event (+ tables + seats), then host secret,
 * then recovery code, then (optionally) the account claim — with no
 * transaction across them. Two failures followed:
 *
 *   (a) A later step failing left an earlier step's rows orphaned:
 *       a venue with no event (event insert failed), or an event
 *       with no usable host setup (secret / recovery provisioning
 *       failed after the event had committed).
 *   (b) The claim-failure sharp edge: when saveToAccount was set
 *       and claimEvent failed, the route answered 500 WITHOUT the
 *       host secret/link — the event existed with a secret nobody
 *       held. The host lost their only access.
 *
 * The fix (see src/app/api/events/route.ts + src/lib/events.ts):
 * venue + event + secret + recovery are ONE transaction (any failure
 * rolls all of them back), and the OPTIONAL claim runs after commit
 * and can never strand the event — a failed claim answers 201 WITH
 * the secret/link, claimed:false and a warning.
 *
 * Failure injection per stage, via SQLite triggers that abort one
 * statement (installed around a single POST, dropped in `finally`
 * so no other test sees them):
 *   - venue insert fails  -> no event row (guard: this passed
 *     before the fix too — a failing venue insert wrote nothing
 *     either way — it pins that a venue failure must not create
 *     an event).
 *   - seats insert fails (event stage) -> no venue row, no event
 *     row. FAILS before the fix (orphan custom venue).
 *   - host_secret_hash update fails (secret stage) -> no venue
 *     row, no event row. FAILS before the fix (orphan event with
 *     no secret — unrecoverable).
 *   - recovery_hash update fails (recovery stage) -> no venue row,
 *     no event row. FAILS before the fix (orphan event whose secret
 *     hash exists but whose raw secret was lost to the 500).
 *   - owner_account_id update fails (claim stage) -> 201 WITH the
 *     secret + link, claimed:false, a warning, the secret still
 *     verifies, and the event stays unowned. FAILS before the fix
 *     (500, no secret — the event was stranded).
 *
 * Runs on SQLite (node:sqlite). The Postgres-path happy path lives
 * in tests/event-creation-atomicity-pg.test.ts (pg-mem emulation —
 * NOT real Postgres; pg-mem does not run the triggers used here).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getDb, row, withTransaction, type DbAdapter } from "@/lib/db";
import { createEventWithHostSecret } from "@/features/events";
import { createCustomVenue, ensureVenues, DEFAULT_VENUES } from "@/features/seating";
import { verifyHostSecret } from "@/lib/host-auth";
import { verifyRecoveryCode } from "@/lib/host-recovery";
import {
  claimEvent,
  createAccount,
  createSession,
  getEventOwnerAccountId,
} from "@/lib/host-accounts";
import { generateLayout } from "@/features/seating";
import { DEFAULT_HALL_SPEC } from "@/features/seating";
import { POST as createEventRoute } from "@/app/api/events/route";
import { useTempDb } from "./setup";

await useTempDb();

const PASSWORD = "correct-horse-battery-staple";
const THEME = DEFAULT_VENUES[0].theme;
const LAYOUT = generateLayout(DEFAULT_HALL_SPEC).tables;

let tagCounter = 0;
function tag(stage: string): string {
  return `P1-8 ${stage} ${++tagCounter}`;
}

let ipCounter = 1;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

async function countRows(sql: string, ...params: unknown[]): Promise<number> {
  const r = row<{ n: number }>(
    await (await getDb()).prepare(sql).get(...params),
  );
  return r?.n ?? 0;
}

async function installTrigger(sql: string): Promise<void> {
  await (await getDb()).exec(sql);
}

async function dropTrigger(name: string): Promise<void> {
  await (await getDb()).exec(`DROP TRIGGER IF EXISTS ${name}`);
}

/** Run `fn` with a trigger installed; the trigger is always dropped. */
async function withTrigger<T>(name: string, sql: string, fn: () => Promise<T>): Promise<T> {
  await installTrigger(sql);
  try {
    return await fn();
  } finally {
    await dropTrigger(name);
  }
}

interface SessionCreds {
  token: string;
  csrfToken: string;
}

async function makeSession(email: string): Promise<SessionCreds> {
  const { account } = await createAccount(email, PASSWORD);
  const { token, csrfToken } = await createSession(account.id);
  return { token, csrfToken };
}

function postEvents(
  body: unknown,
  session?: SessionCreds,
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-forwarded-for": nextIp(),
  };
  if (session) {
    headers.Cookie = `si_session=${session.token}; si_csrf=${session.csrfToken}`;
    headers["x-csrf-token"] = session.csrfToken;
  }
  return createEventRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

function customVenueBody(eventName: string, venueName: string) {
  return {
    name: eventName,
    date: "2027-03-12T19:00:00",
    customVenue: { name: venueName, layout: LAYOUT, theme: THEME, photo: null },
  };
}

describe("POST /api/events — creation atomicity (P1-8)", () => {
  it("venue insert fails -> error, and no event row is created", async () => {
    const eventName = tag("venue-fails");
    const venueName = `${eventName} hall`;
    const res = await withTrigger(
      "p18_fail_custom_venue",
      `CREATE TRIGGER p18_fail_custom_venue BEFORE INSERT ON venues
       WHEN NEW.is_custom = 1
       BEGIN SELECT RAISE(ABORT, 'injected venue failure'); END;`,
      () => postEvents(customVenueBody(eventName, venueName)),
    );
    expect(res.status).toBe(500);
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
    expect(await countRows(`SELECT COUNT(*) AS n FROM venues WHERE name = ?`, venueName)).toBe(0);
  });

  it("event insert fails after the venue was created -> no orphan venue, no event", async () => {
    const eventName = tag("event-fails");
    const venueName = `${eventName} hall`;
    const res = await withTrigger(
      "p18_fail_seats",
      `CREATE TRIGGER p18_fail_seats BEFORE INSERT ON seats
       BEGIN SELECT RAISE(ABORT, 'injected seats failure'); END;`,
      () => postEvents(customVenueBody(eventName, venueName)),
    );
    expect(res.status).toBe(500);
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
    expect(await countRows(`SELECT COUNT(*) AS n FROM venues WHERE name = ?`, venueName)).toBe(0);
  });

  it("host-secret provisioning fails -> no event, no venue (nothing stranded)", async () => {
    const eventName = tag("secret-fails");
    const venueName = `${eventName} hall`;
    const res = await withTrigger(
      "p18_fail_secret",
      `CREATE TRIGGER p18_fail_secret BEFORE UPDATE OF host_secret_hash ON events
       BEGIN SELECT RAISE(ABORT, 'injected secret failure'); END;`,
      () => postEvents(customVenueBody(eventName, venueName)),
    );
    expect(res.status).toBe(500);
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
    expect(await countRows(`SELECT COUNT(*) AS n FROM venues WHERE name = ?`, venueName)).toBe(0);
  });

  it("recovery-code provisioning fails -> no event, no venue (no secret lost to a 500)", async () => {
    const eventName = tag("recovery-fails");
    const venueName = `${eventName} hall`;
    const res = await withTrigger(
      "p18_fail_recovery",
      `CREATE TRIGGER p18_fail_recovery BEFORE UPDATE OF recovery_hash ON events
       BEGIN SELECT RAISE(ABORT, 'injected recovery failure'); END;`,
      () => postEvents(customVenueBody(eventName, venueName)),
    );
    expect(res.status).toBe(500);
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
    expect(await countRows(`SELECT COUNT(*) AS n FROM venues WHERE name = ?`, venueName)).toBe(0);
  });

  it("account claim fails -> 201 WITH the secret + link, claimed:false, warning; secret still works", async () => {
    const eventName = tag("claim-fails");
    const venueName = `${eventName} hall`;
    const session = await makeSession(`p18-claim-${tagCounter}@example.com`);
    const res = await withTrigger(
      "p18_fail_claim",
      `CREATE TRIGGER p18_fail_claim BEFORE UPDATE OF owner_account_id ON events
       BEGIN SELECT RAISE(ABORT, 'injected claim failure'); END;`,
      () =>
        postEvents(
          { ...customVenueBody(eventName, venueName), saveToAccount: true },
          session,
        ),
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.event?.name).toBe(eventName);
    expect(typeof data.hostSecret).toBe("string");
    expect(typeof data.recoveryCode).toBe("string");
    expect(typeof data.hostLink).toBe("string");
    expect(data.hostLink).toContain(data.event.id);
    expect(data.claimed).toBe(false);
    expect(data.warning).toMatch(/could not be saved to your account/);
    // The host is NOT stranded: the returned secret + recovery code
    // both verify against the stored hashes.
    expect(await verifyHostSecret(data.event.id, data.hostSecret)).toBe(true);
    expect(await verifyRecoveryCode(data.event.id, data.recoveryCode)).toBe(true);
    // And the event is genuinely unowned — the host can still claim
    // it later with the link they were just given.
    expect(await getEventOwnerAccountId(data.event.id)).toBeNull();
    const { account: laterAccount } = await createAccount(
      `p18-later-${tagCounter}@example.com`,
      PASSWORD,
    );
    expect(await claimEvent(data.event.id, laterAccount.id)).toEqual({
      outcome: "claimed",
    });
  });

  it("claim succeeds -> 201, claimed:true, no warning, owner set", async () => {
    const eventName = tag("claim-ok");
    const venueName = `${eventName} hall`;
    const session = await makeSession(`p18-ok-${tagCounter}@example.com`);
    const res = await postEvents(
      { ...customVenueBody(eventName, venueName), saveToAccount: true },
      session,
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.claimed).toBe(true);
    expect(data.warning).toBeUndefined();
    expect(typeof data.hostSecret).toBe("string");
    expect(await verifyHostSecret(data.event.id, data.hostSecret)).toBe(true);
    expect(await getEventOwnerAccountId(data.event.id)).not.toBeNull();
  });

  it("anonymous creation (no saveToAccount) -> 201, claimed:false, NO warning", async () => {
    const eventName = tag("anon");
    const venueName = `${eventName} hall`;
    const res = await postEvents(customVenueBody(eventName, venueName));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.claimed).toBe(false);
    expect(data.warning).toBeUndefined();
    expect(typeof data.hostSecret).toBe("string");
  });
});

describe("createEventWithHostSecret — secret + recovery atomic with the event (P1-8)", () => {
  it("secret provisioning fails -> no event row", async () => {
    const eventName = tag("svc-secret-fails");
    await expect(
      withTrigger(
        "p18_svc_fail_secret",
        `CREATE TRIGGER p18_svc_fail_secret BEFORE UPDATE OF host_secret_hash ON events
         BEGIN SELECT RAISE(ABORT, 'injected secret failure'); END;`,
        () =>
          createEventWithHostSecret({
            name: eventName,
            date: "2027-03-12T19:00:00",
            venueId: "grand-hall",
          }),
      ),
    ).rejects.toThrow();
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
  });

  it("recovery provisioning fails -> no event row", async () => {
    const eventName = tag("svc-recovery-fails");
    await expect(
      withTrigger(
        "p18_svc_fail_recovery",
        `CREATE TRIGGER p18_svc_fail_recovery BEFORE UPDATE OF recovery_hash ON events
         BEGIN SELECT RAISE(ABORT, 'injected recovery failure'); END;`,
        () =>
          createEventWithHostSecret({
            name: eventName,
            date: "2027-03-12T19:00:00",
            venueId: "grand-hall",
          }),
      ),
    ).rejects.toThrow();
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
  });

  it("happy path still returns a working secret + recovery code", async () => {
    const eventName = tag("svc-ok");
    const { event, hostSecret, recoveryCode } = await createEventWithHostSecret({
      name: eventName,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(await verifyHostSecret(event.id, hostSecret)).toBe(true);
    expect(await verifyRecoveryCode(event.id, recoveryCode)).toBe(true);
  });

  it("boundary: a pre-existing venue survives a failed event (the route owns venue+event atomicity)", async () => {
    const eventName = tag("svc-orphan");
    const venueName = `${eventName} hall`;
    const venue = await createCustomVenue({
      name: venueName,
      layout: LAYOUT,
      theme: THEME,
      photo: null,
    });
    // The event insert fails (seats trigger) after the venue exists:
    // the service alone cannot roll the venue back (it did not create
    // it) — the ROUTE owns that atomicity. This pins the boundary:
    // the venue row itself survives here by design; the route test
    // above proves the route rolls it back.
    await expect(
      withTrigger(
        "p18_svc_fail_seats",
        `CREATE TRIGGER p18_svc_fail_seats BEFORE INSERT ON seats
         BEGIN SELECT RAISE(ABORT, 'injected seats failure'); END;`,
        () =>
          createEventWithHostSecret({
            name: eventName,
            date: "2027-03-12T19:00:00",
            venueId: venue.id,
          }),
      ),
    ).rejects.toThrow();
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
    expect(await countRows(`SELECT COUNT(*) AS n FROM venues WHERE id = ?`, venue.id)).toBe(1);
  });
});

describe("opts.tx ambient-transaction verification (plan E10 pin, row 5 slice 5F)", () => {
  it("refuses a tx that is not the ambient one, writing nothing", async () => {
    await ensureVenues();
    // Inside a live withTransaction, pass a DIFFERENT tx (one that
    // does not own this callback): the secret/recovery writes join
    // through getDb(), which returns the ambient tx — not the
    // passed one — so proceeding would silently split the
    // atomicity. The verification must refuse loudly, before any
    // write. (On SQLite the tx IS the shared adapter, so identity
    // is the whole check; on Postgres the tx is its own client.)
    const foreignTx = {} as DbAdapter;
    const eventName = tag("ambient-refusal");
    await withTransaction(async () => {
      await expect(
        createEventWithHostSecret(
          { name: eventName, date: "2027-03-12T19:00:00", venueId: "grand-hall" },
          { tx: foreignTx },
        ),
      ).rejects.toThrow(/not the active one/);
    });
    expect(await countRows(`SELECT COUNT(*) AS n FROM events WHERE name = ?`, eventName)).toBe(0);
  });
});
