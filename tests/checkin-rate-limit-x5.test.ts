/**
 * X5 — check-in bucket scoped by event (full-team round, Phase 2).
 *
 * What this build does (src/app/api/checkin/route.ts, plus the
 * mirror in src/app/api/checkin/manual/route.ts — see below):
 * - Two-tier, same shape as S-9 resend: parse the body first
 *   (bounded), keep the global `checkin` pre-limit (60/min,
 *   fail-closed) as the abuse backstop, then apply the per-event
 *   tier — the same `checkin` preset, scoped
 *   `checkin:event:<eventId>:<identity>`. Both tiers run before the
 *   PIN check and before the entry-code lookup. Unscoped scans keep
 *   the global bucket ONLY. No bucket is ever keyed by deviceLabel.
 * - PIN-oracle condition: a failed PIN on POST /api/checkin (and on
 *   the manual route) ALSO spends the S-8 `doorPin` budget (10/min,
 *   fail-closed, scope `door-pin:<eventId>`), exactly as the two
 *   PIN-gated read endpoints do.
 *
 * What the manual-route mirror is for: the review's premise that
 * "manual check-ins go through the same /api/checkin route" is not
 * true of this tree — the door calls POST /api/checkin/manual for
 * manual check-ins (src/components/DoorView.tsx), a separate route
 * with its own global bucket. Without the mirror, a manual check-in
 * would never spend the per-event bucket, so condition 5 (one
 * manual + one scan share one event bucket) could not hold. The
 * mirror is the same shape, same file area; the coordinator can
 * revert that one file and condition 5 fails loudly instead.
 *
 * X5 FOLLOW-UP (Q1 + Q2, security review x5-followup-review.md):
 * - Q1 decision (i): the global tier is now the NEW `checkinGlobal`
 *   preset (120/min), used only by the global tier of the scan and
 *   manual routes; the per-event tier stays on `checkin` (60/min).
 *   Do NOT bump LIMITS.checkin — that would raise the per-event
 *   tier to 120 too. The old same-IP coupling proof below is now the
 *   NEW 4a (A rushes, B unaffected, 0x429 same IP), and the
 *   unscoped-cap proof flips from 60/61st to 120/121st. Probes
 *   M1–M5 (review measurement spec) live in their own describe.
 * - Q2: POST /api/checkin/sync is a fifth PIN oracle no longer —
 *   a failed PIN in the sync loop spends the shared `doorPin`
 *   budget exactly once per failed request, on the first entry
 *   whose PIN was actually evaluated and failed, fail-closed.
 *   Its tests live in their own describe below.
 *
 * ONE HONEST LIMIT, NOW LIFTED (old condition 4a): the global tier
 * used to stay at 60/min per identity, same as the per-event tier,
 * so for one IP the global bucket was the binding constraint and
 * event B's scan 429'd on the GLOBAL tier after A's rush. Q1 (i)
 * raises ONLY the global backstop to 120/min, so the per-event tier
 * now binds first for any single event and two venues sharing one
 * NAT at realistic pace (80/min combined, probe M1) no longer 429
 * each other. Three venues rushing at once on one NAT still hit
 * the backstop — that is the backstop doing its job, and the
 * outbox degrades it to "scan queued, syncs later", never "guest
 * turned away" (condition 6 below, unchanged).
 *
 * Cases covered (one test each): preset shape (incl. the new
 * checkinGlobal 120/min + checkin still 60); 60 scoped scans fill
 * both counter rows (per-event 61 / global 61 after the refused
 * 61st); cross-event isolation across identities; same-event
 * two-phone realistic pace (40/min → 0×429); same-IP cross-event
 * isolation (new 4a: A rushes, B unaffected, 0×429); unscoped
 * scans never touch a per-event bucket + still spend the global
 * backstop (120/121st); manual + scan share one per-event bucket;
 * manual counts toward the 60 cap; 429 mid-night → queued → syncs
 * after the window → guest admitted; PIN-oracle spend on the scan
 * route (10×403 then 429, correct PIN still works, shared bucket
 * with the read endpoints, missing PIN counts, no-PIN events +
 * unscoped scans never spend it); the same spend on the manual
 * route; a scan naming a nonexistent event still spends the
 * per-event bucket keyed by the claimed id; garbage bodies never
 * spend a bucket; Q1 probes M1–M5; Q2 sync-oracle tests (10×403
 * then 429, 200-entry correct batch spends 0, multi-event scoping,
 * cross-oracle sharing, outbox survives a sync 429).
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent, doorCredHeaders, doorCredentials, withDoorCreds } from "./setup";
import { __setDbForTests, closeDb, getDb, rows } from "@/lib/db";
import { saveGuests, getGuestById } from "@/features/guests";
import { updateEventSettings } from "@/features/events";
import { confirmBooking, holdSeat } from "@/features/seating";
import { listSeats } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import { LIMITS } from "@/lib/rate-limit";
import { POST as scanRoute } from "@/app/api/checkin/route";
import { POST as manualRoute } from "@/app/api/checkin/manual/route";
import { POST as syncRoute } from "@/app/api/checkin/sync/route";
import { GET as stillOutsideRoute } from "@/app/api/checkin/still-outside/route";
import { queueCheckIn, loadOutbox, drainOutbox } from "@/lib/checkin-queue";

const mainFile = await useTempDb();

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = mainFile;
});

let ipCounter = 0;
function nextIp(): string {
  return `203.0.113.${(ipCounter++ % 250) + 1}`;
}

const SCANNED_AT = "2027-03-12T19:02:00.000Z";
const DUMMY_CODE = "ZZ-ZZ99-ZZ"; // Well-formed, unknown — spends the bucket, answers 404.
const PIN = "1357";

function postReq(url: string, ip: string, body: unknown): NextRequest {
  // Security A: door calls carry the credential (header for the
  // single-event routes, per-entry for sync batches).
  // Perf slice 2026-12-19: a credentialed scan now earns the
  // raised door tier (300/min), so this suite's 60/120 probes are
  // the ANONYMOUS guessing guard — scan probes send no credential.
  // Manual/sync still carry it (those routes require it).
  const b = body as { eventId?: string; events?: Record<string, unknown>[] };
  if (b.events) withDoorCreds(b as { events: Record<string, unknown>[] });
  const credentialed = url.includes("/manual") || Boolean(b.events);
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "x-vercel-forwarded-for": ip,
      "Content-Type": "application/json",
      ...(credentialed
        ? doorCredHeaders(b.eventId ?? (b.events?.[0]?.eventId as string | undefined))
        : {}),
    },
    body: JSON.stringify(body),
  });
}

/** A scan from a real door device: stored credential in the header. */
function postReqCred(url: string, ip: string, body: unknown): NextRequest {
  const b = body as { eventId?: string };
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "x-vercel-forwarded-for": ip,
      "Content-Type": "application/json",
      ...doorCredHeaders(b.eventId),
    },
    body: JSON.stringify(body),
  });
}

function scanBody(opts: { code: string; eventId?: string; pin?: string }) {
  return {
    operationId: newOperationId(),
    code: opts.code,
    scannedAt: SCANNED_AT,
    ...(opts.eventId ? { eventId: opts.eventId } : {}),
    ...(opts.pin !== undefined ? { pin: opts.pin } : {}),
  };
}

function manualBody(opts: { eventId: string; guestId: string; pin?: string }) {
  return {
    operationId: newOperationId(),
    eventId: opts.eventId,
    guestId: opts.guestId,
    scannedAt: SCANNED_AT,
    ...(opts.pin !== undefined ? { pin: opts.pin } : {}),
  };
}

async function confirmGuest(eventId: string, guestId: string): Promise<void> {
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guestId, seat.id);
  await confirmBooking(guestId, "Meat", null);
}

async function confirmedGuest(eventId: string, name: string) {
  const [guest] = await saveGuests(eventId, [{ name, partySize: 1 }]);
  await confirmGuest(eventId, guest.id);
  return guest;
}

async function pinEvent(name: string) {
  const event = await makeEvent(name);
  await updateEventSettings(event.id, { doorPin: PIN });
  return event;
}

/** Count of one rate-limit counter row (0 when the row does not exist). */
async function counter(key: string): Promise<number> {
  const db = await getDb();
  const found = rows<{ count: number }>(
    await db.prepare(`SELECT count FROM rate_limit_counters WHERE key = ?`).all(key),
  );
  return found.length ? Number(found[0]!.count) : 0;
}

/** clientIdentity for a test IP is `<ip>:` (no account, no extra). */
const keyFor = (preset: string, scope: string, ip: string) => `${preset}:${scope}:${ip}:`;

describe("X5 preset shape", () => {
  it("the per-event tier reuses the checkin preset: 60/min, fail-closed", () => {
    expect(LIMITS.checkin.limit).toBe(60);
    expect(LIMITS.checkin.windowMs).toBe(60_000);
    expect(LIMITS.checkin.failClosed).toBe(true);
  });

  it("Q1: the global tier is the NEW checkinGlobal preset: 120/min, fail-closed — and checkin itself was NOT bumped", () => {
    expect(LIMITS.checkinGlobal.limit).toBe(120);
    expect(LIMITS.checkinGlobal.windowMs).toBe(60_000);
    expect(LIMITS.checkinGlobal.failClosed).toBe(true);
    // The per-event tier must still be 60 — bumping `checkin` to
    // 120 would have raised it too and silently dropped condition 3.
    expect(LIMITS.checkin.limit).toBe(60);
  });

  it("the doorPin budget the PIN-oracle condition spends is 10/min, fail-closed", () => {
    expect(LIMITS.doorPin.limit).toBe(10);
    expect(LIMITS.doorPin.windowMs).toBe(60_000);
    expect(LIMITS.doorPin.failClosed).toBe(true);
  });
});

describe("per-event tier counts", () => {
  it("60 scoped scans fill both the per-event bucket and the global bucket — the counter rows read 60 and 60", async () => {
    const event = await makeEvent(`X5 fill ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 60; i++) {
      const res = await scanRoute(
        postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
      );
      expect(res.status, `scan ${i}`).toBe(404);
    }
    expect(await counter(keyFor("checkin", `event:${event.id}`, ip))).toBe(60);
    // The global tier is the checkinGlobal preset (Q1): same 60
    // hits so far, in its own row.
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(60);
    // The 61st scan is refused by the limit, not by the lookup —
    // by the PER-EVENT tier now (global is 120): the global tier
    // admits it (61 < 120) and the per-event tier refuses it.
    const blocked = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(await counter(keyFor("checkin", `event:${event.id}`, ip))).toBe(61);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(61);
  });

  it("cross-event isolation across identities: event A's 60-scan rush leaves event B's door at 0x429", async () => {
    const a = await makeEvent(`X5 iso-a ${Date.now()}`);
    const b = await makeEvent(`X5 iso-b ${Date.now()}`);
    const guestB = await confirmedGuest(b.id, "Guest Bee");
    const ipA = nextIp();
    const ipB = nextIp();
    for (let i = 0; i < 60; i++) {
      const res = await scanRoute(
        postReq("http://localhost/api/checkin", ipA, scanBody({ code: DUMMY_CODE, eventId: a.id })),
      );
      expect(res.status, `A scan ${i}`).toBe(404);
    }
    // B's door is a different identity: fresh global bucket, fresh
    // per-event bucket — the rush on A is invisible to it.
    const ok = await scanRoute(
      postReq("http://localhost/api/checkin", ipB, scanBody({ code: guestB.entryCode!, eventId: b.id })),
    );
    expect(ok.status).toBe(200);
    expect(await counter(keyFor("checkin", `event:${b.id}`, ipB))).toBe(1);
  });

  it("same-event two-phone REALISTIC pace: 40 scans/min combined from one IP -> 0x429", async () => {
    const event = await makeEvent(`X5 pace ${Date.now()}`);
    const g1 = await confirmedGuest(event.id, "Guest One");
    const g2 = await confirmedGuest(event.id, "Guest Two");
    const ip = nextIp();
    // Two phones behind one venue NAT are ONE identity here; 40
    // scans/min combined is the realistic door pace (a scan every
    // 2-3 s per phone). Two of them are real admissions.
    const first = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: g1.entryCode!, eventId: event.id })),
    );
    expect(first.status).toBe(200);
    const second = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: g2.entryCode!, eventId: event.id })),
    );
    expect(second.status).toBe(200);
    for (let i = 0; i < 38; i++) {
      const res = await scanRoute(
        postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
      );
      expect(res.status, `scan ${i}`).toBe(404);
    }
    expect(await counter(keyFor("checkin", `event:${event.id}`, ip))).toBe(40);
  });

  it("same-IP cross-event (new 4a, Q1): event A's 60-scan rush leaves event B's door at 0x429 from the SAME IP", async () => {
    const a = await makeEvent(`X5 couple-a ${Date.now()}`);
    const b = await makeEvent(`X5 couple-b ${Date.now()}`);
    const guestB = await confirmedGuest(b.id, "Guest Bee");
    const ip = nextIp();
    for (let i = 0; i < 60; i++) {
      expect(
        (await scanRoute(
          postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: a.id })),
        )).status,
      ).toBe(404);
    }
    // Same IP, other event: A's rush spent 60 of the global
    // backstop's 120, so B's scan is admitted — the per-event tier
    // (60) binds per event, the global tier (120) only on aggregate.
    const ok = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: guestB.entryCode!, eventId: b.id })),
    );
    expect(ok.status).toBe(200);
    expect(await counter(keyFor("checkin", `event:${b.id}`, ip))).toBe(1);
    expect(await counter(keyFor("checkin", `event:${a.id}`, ip))).toBe(60);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(61);
  });
});

describe("unscoped scans keep the global bucket ONLY (condition 2)", () => {
  it("unscoped scans never touch a per-event bucket", async () => {
    const event = await makeEvent(`X5 unscoped ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 5; i++) {
      const res = await scanRoute(
        postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE })),
      );
      expect(res.status, `scan ${i}`).toBe(404);
    }
    expect(await counter(keyFor("checkin", `event:${event.id}`, ip))).toBe(0);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(5);
  });

  it("unscoped scans still spend the global backstop: 120 unscoped -> the 121st 429s, and a scoped scan after it 429s on the global tier", async () => {
    const event = await makeEvent(`X5 unscoped-cap ${Date.now()}`);
    const guest = await confirmedGuest(event.id, "Guest One");
    const ip = nextIp();
    for (let i = 0; i < 120; i++) {
      expect(
        (await scanRoute(postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE })))).status,
        `unscoped ${i}`,
      ).toBe(404);
    }
    const blocked = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE })),
    );
    expect(blocked.status).toBe(429);
    // A scoped scan from the same IP is refused too — by the global
    // backstop, not by the event bucket: it never reaches the
    // per-event tier, so that bucket stays empty. The refused scan
    // still claims the global bucket (122) before being refused —
    // the claim is what the counter records, same as doorPin.
    const scoped = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: guest.entryCode!, eventId: event.id })),
    );
    expect(scoped.status).toBe(429);
    expect(await counter(keyFor("checkin", `event:${event.id}`, ip))).toBe(0);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(122);
  });
});

describe("manual + scan share one per-event bucket (condition 5)", () => {
  it("one manual check-in + one credentialed scan both spend the same door event bucket", async () => {
    const event = await makeEvent(`X5 manual-share ${Date.now()}`);
    const gScan = await confirmedGuest(event.id, "Guest Scan");
    const gManual = await confirmedGuest(event.id, "Guest Manual");
    const ip = nextIp();
    const scan = await scanRoute(
      postReqCred("http://localhost/api/checkin", ip, scanBody({ code: gScan.entryCode!, eventId: event.id })),
    );
    expect(scan.status).toBe(200);
    const manual = await manualRoute(
      postReq("http://localhost/api/checkin/manual", ip, manualBody({ eventId: event.id, guestId: gManual.id })),
    );
    expect(manual.status).toBe(200);
    expect(await counter(keyFor("checkinDoor", `event:${event.id}`, ip))).toBe(2);
    expect(await counter(keyFor("checkinDoorGlobal", "checkin", ip))).toBe(2);
  });

  it("manual counts toward the door bucket, not the 60 cap: 59 credentialed scans + 1 manual = 60, the next credentialed scan still passes", async () => {
    const event = await makeEvent(`X5 manual-cap ${Date.now()}`);
    const gManual = await confirmedGuest(event.id, "Guest Manual");
    const ip = nextIp();
    for (let i = 0; i < 59; i++) {
      expect(
        (await scanRoute(
          postReqCred("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
        )).status,
        `scan ${i}`,
      ).toBe(404);
    }
    const manual = await manualRoute(
      postReq("http://localhost/api/checkin/manual", ip, manualBody({ eventId: event.id, guestId: gManual.id })),
    );
    expect(manual.status).toBe(200);
    expect(await counter(keyFor("checkinDoor", `event:${event.id}`, ip))).toBe(60);
    const next = await scanRoute(
      postReqCred("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
    );
    expect(next.status).toBe(404); // dummy code, admitted by the door tier
  });
});

describe("a 429 at the door degrades to the outbox, never to turning a guest away (condition 6)", () => {
  it("a 429 mid-night queues the scan and it syncs after the window, with the guest admitted", async () => {
    const event = await makeEvent(`X5 outbox ${Date.now()}`);
    const guest = await confirmedGuest(event.id, "Guest One");
    const ip = nextIp();
    for (let i = 0; i < 60; i++) {
      expect(
        (await scanRoute(
          postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
        )).status,
        `rush ${i}`,
      ).toBe(404);
    }
    // The guest's scan, mid-rush: refused with Retry-After.
    const refused = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: guest.entryCode!, eventId: event.id })),
    );
    expect(refused.status).toBe(429);
    expect((await refused.json()).code).toBe("RATE_LIMITED");
    expect(refused.headers.get("Retry-After")).toBeTruthy();

    // The door queues it instead of turning the guest away — the
    // real client queue code, against a stubbed localStorage (this
    // file runs in node, where `window` does not exist).
    const store = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };
    try {
      const queued = queueCheckIn(guest.entryCode!, "door-1", event.id);
      expect(loadOutbox()).toHaveLength(1);
      expect(loadOutbox()[0]!.code).toBe(guest.entryCode!);
      expect(loadOutbox()[0]!.eventId).toBe(event.id);

      // After the window, the door drains the outbox through the
      // sync route (its own `checkin-sync` bucket, so the drain is
      // not blocked by the exhausted scan bucket) and the guest is
      // admitted.
      vi.useFakeTimers();
      try {
        vi.setSystemTime(Date.now() + 61_000);
        const drained = await syncRoute(
          postReq("http://localhost/api/checkin/sync", ip, { events: loadOutbox() }),
        );
        expect(drained.status).toBe(200);
        const drainedBody = await drained.json();
        expect(drainedBody.accepted).toHaveLength(1);
        expect(drainedBody.accepted[0].operationId).toBe(queued.operationId);
        expect(drainedBody.rejected).toHaveLength(0);
        const admitted = await getGuestById(guest.id);
        expect(admitted!.checkedInAt).toBeTruthy();
        // And the live path is open again after the window: a
        // re-scan of the same code answers "Already in", not 429.
        const retry = await scanRoute(
          postReq("http://localhost/api/checkin", ip, scanBody({ code: guest.entryCode!, eventId: event.id })),
        );
        expect(retry.status).toBe(200);
      } finally {
        vi.useRealTimers();
      }
    } finally {
      delete (globalThis as unknown as { window?: unknown }).window;
    }
  });
});

describe("PIN-oracle condition: a failed PIN spends the shared doorPin budget", () => {
  it("10 wrong PINs on POST /api/checkin answer 403, the 11th answers 429 — and the right PIN still works", async () => {
    const event = await pinEvent(`X5 oracle ${Date.now()}`);
    const guest = await confirmedGuest(event.id, "Guest One");
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      const res = await scanRoute(
        postReq(
          "http://localhost/api/checkin",
          ip,
          scanBody({ code: DUMMY_CODE, eventId: event.id, pin: `000${i}` }),
        ),
      );
      expect(res.status, `wrong ${i}`).toBe(403);
      expect((await res.json()).code).toBe("WRONG_PIN");
    }
    const blocked = await scanRoute(
      postReq(
        "http://localhost/api/checkin",
        ip,
        scanBody({ code: DUMMY_CODE, eventId: event.id, pin: "9999" }),
      ),
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    // The 11th attempt claimed the doorPin bucket (count 11) before
    // being refused — the spend is real, not a free 429.
    expect(await counter(keyFor("doorPin", `door-pin:${event.id}`, ip))).toBe(11);
    // The 429 is the doorPin budget, not the checkin tier (12 hits
    // < 60): the right PIN still opens the door.
    const ok = await scanRoute(
      postReq(
        "http://localhost/api/checkin",
        ip,
        scanBody({ code: guest.entryCode!, eventId: event.id, pin: PIN }),
      ),
    );
    expect(ok.status).toBe(200);
  });

  it("the checkin route shares the doorPin bucket with the PIN-gated read endpoints", async () => {
    const event = await pinEvent(`X5 oracle-shared ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await stillOutsideRoute(
          new NextRequest(
            `http://localhost/api/checkin/still-outside?event=${event.id}&pin=000${i}`,
            { method: "GET", headers: { "x-vercel-forwarded-for": ip, ...doorCredHeaders(event.id) } },
          ),
        )).status,
        `read wrong ${i}`,
      ).toBe(403);
    }
    // Same identity, same event, other oracle: the shared scope is
    // already spent — a guess here is 429, not a fresh 403.
    const viaCheckin = await scanRoute(
      postReq(
        "http://localhost/api/checkin",
        ip,
        scanBody({ code: DUMMY_CODE, eventId: event.id, pin: "9999" }),
      ),
    );
    expect(viaCheckin.status).toBe(429);
    // And the other direction: exhausting via checkin blocks the read
    // oracle too. Fresh event + IP so the counts are clean.
    const event2 = await pinEvent(`X5 oracle-shared2 ${Date.now()}`);
    const ip2 = nextIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await scanRoute(
          postReq(
            "http://localhost/api/checkin",
            ip2,
            scanBody({ code: DUMMY_CODE, eventId: event2.id, pin: `111${i % 10}` }),
          ),
        )).status,
      ).toBe(403);
    }
    const viaRead = await stillOutsideRoute(
      new NextRequest(
        `http://localhost/api/checkin/still-outside?event=${event2.id}&pin=9999`,
        { method: "GET", headers: { "x-vercel-forwarded-for": ip2, ...doorCredHeaders(event2.id) } },
      ),
    );
    expect(viaRead.status).toBe(429);
  });

  it("a missing PIN counts exactly like a wrong one", async () => {
    const event = await pinEvent(`X5 oracle-missing ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await scanRoute(
          postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
        )).status,
        `missing ${i}`,
      ).toBe(403);
    }
    const blocked = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
    );
    expect(blocked.status).toBe(429);
  });

  it("an event with no PIN set never spends doorPin, and neither does an unscoped scan", async () => {
    const event = await makeEvent(`X5 oracle-nopin ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 3; i++) {
      const res = await scanRoute(
        postReq(
          "http://localhost/api/checkin",
          ip,
          scanBody({ code: DUMMY_CODE, eventId: event.id, pin: "whatever" }),
        ),
      );
      expect(res.status, `no-pin scan ${i}`).toBe(404);
    }
    expect(await counter(keyFor("doorPin", `door-pin:${event.id}`, ip))).toBe(0);
    const unscoped = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, pin: "whatever" })),
    );
    expect(unscoped.status).toBe(404);
    const db = await getDb();
    const spent = rows<{ key: string }>(
      await db
        .prepare(`SELECT key FROM rate_limit_counters WHERE key LIKE ?`)
        .all(`doorPin:%:${ip}:%`),
    );
    expect(spent).toHaveLength(0);
  });

  it("the manual route is a PIN oracle too: 10 wrong PINs -> 403, the 11th -> 429, and the right PIN still works", async () => {
    const event = await pinEvent(`X5 oracle-manual ${Date.now()}`);
    const gWrong = await confirmedGuest(event.id, "Guest Wrong");
    const gRight = await confirmedGuest(event.id, "Guest Right");
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      const res = await manualRoute(
        postReq(
          "http://localhost/api/checkin/manual",
          ip,
          manualBody({ eventId: event.id, guestId: gWrong.id, pin: `000${i}` }),
        ),
      );
      expect(res.status, `wrong ${i}`).toBe(403);
      expect((await res.json()).code).toBe("WRONG_PIN");
    }
    const blocked = await manualRoute(
      postReq(
        "http://localhost/api/checkin/manual",
        ip,
        manualBody({ eventId: event.id, guestId: gWrong.id, pin: "9999" }),
      ),
    );
    expect(blocked.status).toBe(429);
    // The manual route shares the same scope, so a wrong-PIN scan
    // is refused too — one budget across all oracles.
    const viaScan = await scanRoute(
      postReq(
        "http://localhost/api/checkin",
        ip,
        scanBody({ code: DUMMY_CODE, eventId: event.id, pin: "9999" }),
      ),
    );
    expect(viaScan.status).toBe(429);
    // The right PIN still opens the door for another guest.
    const ok = await manualRoute(
      postReq(
        "http://localhost/api/checkin/manual",
        ip,
        manualBody({ eventId: event.id, guestId: gRight.id, pin: PIN }),
      ),
    );
    expect(ok.status).toBe(200);
  });
});

describe("limiter keys on the claimed id before any lookup", () => {
  it("a scan naming a nonexistent event still spends the per-event bucket keyed by the claimed id", async () => {
    const bogus = "evt-does-not-exist";
    const ip = nextIp();
    for (let i = 0; i < 60; i++) {
      const res = await scanRoute(
        postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: bogus })),
      );
      expect(res.status, `scan ${i}`).toBe(404);
    }
    expect(await counter(keyFor("checkin", `event:${bogus}`, ip))).toBe(60);
    const blocked = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: bogus })),
    );
    expect(blocked.status).toBe(429);
  });

  it("garbage never spends a bucket: an invalid body answers 400 even at the limit", async () => {
    const event = await makeEvent(`X5 garbage ${Date.now()}`);
    const ip = nextIp();
    for (let i = 0; i < 60; i++) {
      expect(
        (await scanRoute(
          postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: event.id })),
        )).status,
      ).toBe(404);
    }
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(60);
    const garbage = new NextRequest("http://localhost/api/checkin", {
      method: "POST",
      headers: {
        "x-vercel-forwarded-for": ip,
        "Content-Type": "application/json",
      },
      body: "{not json",
    });
    const res = await scanRoute(garbage);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID_JSON");
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(60);
  });
});

/**
 * Q1 measurement spec M1–M5 (x5-followup-review.md, exact). Local
 * SQLite temp-DB harness only, `x-vercel-forwarded-for` identities,
 * same IP unless stated. All probes run against the NEW shape:
 * global tier = `checkinGlobal` 120/min, per-event tier = `checkin`
 * 60/min.
 */
function syncEntry(opts: { code: string; eventId?: string; pin?: string }) {
  return {
    operationId: newOperationId(),
    code: opts.code,
    scannedAt: SCANNED_AT,
    ...(opts.eventId ? { eventId: opts.eventId } : {}),
    ...(opts.pin !== undefined ? { pin: opts.pin } : {}),
  };
}

describe("Q1 probes M1–M5 (follow-up review measurement spec)", () => {
  it("M1 — two-event realistic pace, same IP: A 40 + B 40 interleaved (80/min combined) -> 0x429; global 80, per-event 40/40", async () => {
    const a = await makeEvent(`X5 M1-a ${Date.now()}`);
    const b = await makeEvent(`X5 M1-b ${Date.now()}`);
    const gA1 = await confirmedGuest(a.id, "Guest A1");
    const gA2 = await confirmedGuest(a.id, "Guest A2");
    const gB1 = await confirmedGuest(b.id, "Guest B1");
    const gB2 = await confirmedGuest(b.id, "Guest B2");
    const ip = nextIp();
    // Two real admissions per event, the rest well-formed unknown
    // codes, interleaved A/B — the two-venues-one-NAT motivation.
    const scans: { code: string; eventId: string }[] = [
      { code: gA1.entryCode!, eventId: a.id },
      { code: gB1.entryCode!, eventId: b.id },
      { code: gA2.entryCode!, eventId: a.id },
      { code: gB2.entryCode!, eventId: b.id },
    ];
    for (let i = 0; i < 38; i++) {
      scans.push({ code: DUMMY_CODE, eventId: a.id });
      scans.push({ code: DUMMY_CODE, eventId: b.id });
    }
    expect(scans).toHaveLength(80);
    let refused = 0;
    let admitted = 0;
    for (const s of scans) {
      const res = await scanRoute(
        postReq("http://localhost/api/checkin", ip, scanBody(s)),
      );
      if (res.status === 429) refused++;
      if (res.status === 200) admitted++;
      expect(res.status, `scan ${s.eventId === a.id ? "A" : "B"}`).not.toBe(429);
    }
    expect(refused).toBe(0);
    expect(admitted).toBe(4);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(80);
    expect(await counter(keyFor("checkin", `event:${a.id}`, ip))).toBe(40);
    expect(await counter(keyFor("checkin", `event:${b.id}`, ip))).toBe(40);
  });

  it("M2 — per-event tier binds (discriminating probe): 61 scoped scans -> 61st 429, then a scan for a DIFFERENT event from the same IP -> 200 (not 429)", async () => {
    const a = await makeEvent(`X5 M2-a ${Date.now()}`);
    const b = await makeEvent(`X5 M2-b ${Date.now()}`);
    const guestB = await confirmedGuest(b.id, "Guest Bee");
    const ip = nextIp();
    for (let i = 0; i < 60; i++) {
      expect(
        (await scanRoute(
          postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: a.id })),
        )).status,
        `A scan ${i}`,
      ).toBe(404);
    }
    const blocked = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId: a.id })),
    );
    expect(blocked.status).toBe(429);
    // The 429 came from the PER-EVENT tier (global counter 61 <
    // 120), so a scan for another event from the same IP is fine.
    const ok = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: guestB.entryCode!, eventId: b.id })),
    );
    expect(ok.status).toBe(200);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(62);
    expect(await counter(keyFor("checkin", `event:${a.id}`, ip))).toBe(61);
    expect(await counter(keyFor("checkin", `event:${b.id}`, ip))).toBe(1);
  });

  it("M3 — global backstop still binds: 121 unscoped scans -> 121st 429; and A 60 + B 60 + 1 unscoped -> 429 (global 121)", async () => {
    const ip = nextIp();
    for (let i = 0; i < 120; i++) {
      expect(
        (await scanRoute(postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE })))).status,
        `unscoped ${i}`,
      ).toBe(404);
    }
    const blocked = await scanRoute(
      postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE })),
    );
    expect(blocked.status).toBe(429);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(121);

    // Aggregate across events: A 60 + B 60 fills the backstop, the
    // next unscoped scan is the 121st global hit and is refused.
    const a = await makeEvent(`X5 M3-a ${Date.now()}`);
    const b = await makeEvent(`X5 M3-b ${Date.now()}`);
    const ip2 = nextIp();
    for (let i = 0; i < 60; i++) {
      expect(
        (await scanRoute(
          postReq("http://localhost/api/checkin", ip2, scanBody({ code: DUMMY_CODE, eventId: a.id })),
        )).status,
        `A ${i}`,
      ).toBe(404);
      expect(
        (await scanRoute(
          postReq("http://localhost/api/checkin", ip2, scanBody({ code: DUMMY_CODE, eventId: b.id })),
        )).status,
        `B ${i}`,
      ).toBe(404);
    }
    expect(await counter(keyFor("checkinGlobal", "checkin", ip2))).toBe(120);
    const aggregate = await scanRoute(
      postReq("http://localhost/api/checkin", ip2, scanBody({ code: DUMMY_CODE })),
    );
    expect(aggregate.status).toBe(429);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip2))).toBe(121);
  });

  it("M4 — PIN oracle unchanged under the new global: 10 wrong-PIN scans -> 403, 11th -> 429, doorPin counter 11, correct-PIN scan right after -> 200", async () => {
    const event = await pinEvent(`X5 M4 ${Date.now()}`);
    const guest = await confirmedGuest(event.id, "Guest One");
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      const res = await scanRoute(
        postReq(
          "http://localhost/api/checkin",
          ip,
          scanBody({ code: DUMMY_CODE, eventId: event.id, pin: `000${i}` }),
        ),
      );
      expect(res.status, `wrong ${i}`).toBe(403);
      expect((await res.json()).code).toBe("WRONG_PIN");
    }
    const blocked = await scanRoute(
      postReq(
        "http://localhost/api/checkin",
        ip,
        scanBody({ code: DUMMY_CODE, eventId: event.id, pin: "9999" }),
      ),
    );
    expect(blocked.status).toBe(429);
    expect(await counter(keyFor("doorPin", `door-pin:${event.id}`, ip))).toBe(11);
    const ok = await scanRoute(
      postReq(
        "http://localhost/api/checkin",
        ip,
        scanBody({ code: guest.entryCode!, eventId: event.id, pin: PIN }),
      ),
    );
    expect(ok.status).toBe(200);
  });

  it("M5 — cost sanity: p50/p95 of POST /api/checkin under a sustained 120/min single-IP load (in-process handler time, local SQLite)", async () => {
    const a = await makeEvent(`X5 M5-a ${Date.now()}`);
    const b = await makeEvent(`X5 M5-b ${Date.now()}`);
    const ip = nextIp();
    // 120 scans in one minute at the backstop: 60 per event, so
    // neither per-event tier binds and every scan reaches the
    // lookup. Each scan pays exactly the X5 shape — 2 counter
    // upserts (global + per-event) + getEvent + code lookup — no
    // new query per scan was added by the follow-up.
    const latencies: number[] = [];
    let refused = 0;
    for (let i = 0; i < 60; i++) {
      for (const eventId of [a.id, b.id]) {
        const start = performance.now();
        const res = await scanRoute(
          postReq("http://localhost/api/checkin", ip, scanBody({ code: DUMMY_CODE, eventId })),
        );
        latencies.push(performance.now() - start);
        if (res.status === 429) refused++;
        expect(res.status, `scan ${i} ${eventId === a.id ? "A" : "B"}`).toBe(404);
      }
    }
    expect(refused).toBe(0);
    expect(await counter(keyFor("checkinGlobal", "checkin", ip))).toBe(120);
    expect(await counter(keyFor("checkin", `event:${a.id}`, ip))).toBe(60);
    expect(await counter(keyFor("checkin", `event:${b.id}`, ip))).toBe(60);
    const sorted = [...latencies].sort((x, y) => x - y);
    const p50 = sorted[Math.floor(0.5 * (sorted.length - 1))]!;
    const p95 = sorted[Math.floor(0.95 * (sorted.length - 1))]!;
    const max = sorted[sorted.length - 1]!;
    // Printed so the numbers land in the test log for the report;
    // asserted only loosely — this is a local-harness sanity
    // number, not a production SLO.
    console.log(
      `M5 POST /api/checkin 120 scans, 1 IP, local SQLite: ` +
        `p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms max=${max.toFixed(2)}ms, 0x429, ` +
        `counters global=120 per-event=60/60 (2 upserts + getEvent + code lookup per scan, unchanged vs X5)`,
    );
    expect(p50).toBeLessThan(100);
    expect(p95).toBeLessThan(500);
  });
});

/**
 * Q2 — /api/checkin/sync is a fifth PIN oracle no longer
 * (x5-followup-review.md). Spend rule: exactly ONCE per failed
 * request, on the first entry whose PIN was actually evaluated and
 * failed, scope `door-pin:<eventId>`, fail-closed (429 when the
 * budget is exhausted, else 403 WRONG_PIN). Spend nothing when no
 * PIN was evaluated and failed. Explicitly NOT built here: a
 * per-event `checkin` tier on sync, moving its pre-limit, per-entry
 * spend, changing whole-batch 403 semantics.
 */
describe("Q2 — sync PIN oracle: one doorPin spend per failed request", () => {
  it("10 wrong-PIN syncs -> 403, the 11th -> 429 — and a correct-PIN sync right after still works", async () => {
    const event = await pinEvent(`X5 Q2 ${Date.now()}`);
    const guest = await confirmedGuest(event.id, "Guest One");
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      const res = await syncRoute(
        postReq("http://localhost/api/checkin/sync", ip, {
          events: [syncEntry({ code: DUMMY_CODE, eventId: event.id, pin: `000${i}` })],
        }),
      );
      expect(res.status, `wrong ${i}`).toBe(403);
      expect((await res.json()).code).toBe("WRONG_PIN");
    }
    const blocked = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, {
        events: [syncEntry({ code: DUMMY_CODE, eventId: event.id, pin: "9999" })],
      }),
    );
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).code).toBe("RATE_LIMITED");
    expect(await counter(keyFor("doorPin", `door-pin:${event.id}`, ip))).toBe(11);
    // The 429 is the doorPin budget, not the sync pre-limit
    // (12 sync hits < 60): the right PIN still drains.
    const ok = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, {
        events: [syncEntry({ code: guest.entryCode!, eventId: event.id, pin: PIN })],
      }),
    );
    expect(ok.status).toBe(200);
    const okBody = await ok.json();
    expect(okBody.accepted).toHaveLength(1);
  });

  it("a correct-PIN 200-entry batch spends ZERO doorPin and counts as ONE checkin-sync request", async () => {
    const event = await pinEvent(`X5 Q2-200 ${Date.now()}`);
    const ip = nextIp();
    const entries = Array.from({ length: 200 }, () =>
      syncEntry({ code: DUMMY_CODE, eventId: event.id, pin: PIN }),
    );
    const res = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, { events: entries }),
    );
    expect(res.status).toBe(200);
    expect(await counter(keyFor("doorPin", `door-pin:${event.id}`, ip))).toBe(0);
    expect(await counter(keyFor("checkin", "checkin-sync", ip))).toBe(1);
  });

  it("multi-event scoping: only the FIRST failing entry's event is spent — never the event whose PIN was correct, never a later entry", async () => {
    const a = await pinEvent(`X5 Q2-multi-a ${Date.now()}`);
    const b = await pinEvent(`X5 Q2-multi-b ${Date.now()}`);
    const ip = nextIp();
    // First entry correct (A), second guesses B's PIN: spend B only.
    const res = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, {
        events: [
          syncEntry({ code: DUMMY_CODE, eventId: a.id, pin: PIN }),
          syncEntry({ code: DUMMY_CODE, eventId: b.id, pin: "9999" }),
        ],
      }),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("WRONG_PIN");
    expect(await counter(keyFor("doorPin", `door-pin:${a.id}`, ip))).toBe(0);
    expect(await counter(keyFor("doorPin", `door-pin:${b.id}`, ip))).toBe(1);

    // Fresh IP: first entry guesses A's PIN, second guesses B's —
    // the loop returns on A, so B's PIN was never evaluated: spend A only.
    const ip2 = nextIp();
    const res2 = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip2, {
        events: [
          syncEntry({ code: DUMMY_CODE, eventId: a.id, pin: "9999" }),
          syncEntry({ code: DUMMY_CODE, eventId: b.id, pin: "8888" }),
        ],
      }),
    );
    expect(res2.status).toBe(403);
    expect(await counter(keyFor("doorPin", `door-pin:${a.id}`, ip2))).toBe(1);
    expect(await counter(keyFor("doorPin", `door-pin:${b.id}`, ip2))).toBe(0);
  });

  it("sync shares the one doorPin budget with the scan / manual / read oracles, in both directions", async () => {
    const event = await pinEvent(`X5 Q2-shared ${Date.now()}`);
    const ip = nextIp();
    // Exhaust via the read oracle, then a sync guess is 429.
    for (let i = 0; i < 10; i++) {
      expect(
        (await stillOutsideRoute(
          new NextRequest(
            `http://localhost/api/checkin/still-outside?event=${event.id}&pin=000${i}`,
            { method: "GET", headers: { "x-vercel-forwarded-for": ip, ...doorCredHeaders(event.id) } },
          ),
        )).status,
        `read wrong ${i}`,
      ).toBe(403);
    }
    const viaSync = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, {
        events: [syncEntry({ code: DUMMY_CODE, eventId: event.id, pin: "9999" })],
      }),
    );
    expect(viaSync.status).toBe(429);

    // And the other direction: exhaust via sync, then a scan guess
    // is 429 too. Fresh event + IP so the counts are clean.
    const event2 = await pinEvent(`X5 Q2-shared2 ${Date.now()}`);
    const ip2 = nextIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await syncRoute(
          postReq("http://localhost/api/checkin/sync", ip2, {
            events: [syncEntry({ code: DUMMY_CODE, eventId: event2.id, pin: `111${i % 10}` })],
          }),
        )).status,
        `sync wrong ${i}`,
      ).toBe(403);
    }
    const viaScan = await scanRoute(
      postReq(
        "http://localhost/api/checkin",
        ip2,
        scanBody({ code: DUMMY_CODE, eventId: event2.id, pin: "9999" }),
      ),
    );
    expect(viaScan.status).toBe(429);
  });

  it("an outbox survives a sync 429: drainOutbox throws before removing anything, entries stay queued", async () => {
    const event = await pinEvent(`X5 Q2-outbox ${Date.now()}`);
    const guest = await confirmedGuest(event.id, "Guest One");
    const ip = nextIp();
    const store = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };
    // Route drainOutbox's fetch at the real sync route, as the same
    // IP the door scans from (the real door sends no IP header of
    // its own — the edge writes it; the stub merges it in).
    const realFetch = (globalThis as unknown as { fetch?: unknown }).fetch;
    (globalThis as unknown as { fetch: unknown }).fetch = async (
      _url: string,
      init: { headers: Record<string, string>; body: string },
    ) =>
      syncRoute(
        new NextRequest("http://localhost/api/checkin/sync", {
          method: "POST",
          headers: { ...init.headers, "x-vercel-forwarded-for": ip },
          body: init.body,
        }),
      );
    try {
      // The guest's scan was queued offline with NO PIN attached
      // (old door device) — it will fail the PIN loop on drain.
      const queued = queueCheckIn(guest.entryCode!, "door-1", event.id, undefined, undefined, doorCredentials.get(event.id));
      expect(loadOutbox()).toHaveLength(1);
      expect(loadOutbox()[0]!.operationId).toBe(queued.operationId);

      // Exhaust the doorPin budget with 10 wrong-PIN syncs.
      for (let i = 0; i < 10; i++) {
        expect(
          (await syncRoute(
            postReq("http://localhost/api/checkin/sync", ip, {
              events: [syncEntry({ code: DUMMY_CODE, eventId: event.id, pin: `000${i}` })],
            }),
          )).status,
          `wrong ${i}`,
        ).toBe(403);
      }
      // The drain is the 11th doorPin spend: 429, and drainOutbox
      // throws BEFORE removing anything.
      await expect(drainOutbox()).rejects.toThrow("Sync failed: 429");
      expect(await counter(keyFor("doorPin", `door-pin:${event.id}`, ip))).toBe(11);
      expect(loadOutbox()).toHaveLength(1);
      expect(loadOutbox()[0]!.operationId).toBe(queued.operationId);
      expect(loadOutbox()[0]!.code).toBe(guest.entryCode!);
    } finally {
      (globalThis as unknown as { fetch?: unknown }).fetch = realFetch;
      delete (globalThis as unknown as { window?: unknown }).window;
    }
  });

  it("no PIN evaluated, no spend: unscoped entries, a missing event, and a PIN-less event never touch doorPin", async () => {
    const pinless = await makeEvent(`X5 Q2-nopin ${Date.now()}`);
    const ip = nextIp();
    // Unscoped entry: no eventId, PIN check skipped entirely.
    const unscoped = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, {
        events: [syncEntry({ code: DUMMY_CODE, pin: "whatever" })],
      }),
    );
    expect(unscoped.status).toBe(200);
    // Entry for a nonexistent event: getEvent -> null, check skipped.
    const missing = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, {
        events: [syncEntry({ code: DUMMY_CODE, eventId: "evt-does-not-exist", pin: "whatever" })],
      }),
    );
    expect(missing.status).toBe(200);
    // PIN-less event: no PIN to fail against.
    const noPin = await syncRoute(
      postReq("http://localhost/api/checkin/sync", ip, {
        events: [syncEntry({ code: DUMMY_CODE, eventId: pinless.id, pin: "whatever" })],
      }),
    );
    expect(noPin.status).toBe(200);
    const db = await getDb();
    const spent = rows<{ key: string }>(
      await db
        .prepare(`SELECT key FROM rate_limit_counters WHERE key LIKE ?`)
        .all(`doorPin:%:${ip}:%`),
    );
    expect(spent).toHaveLength(0);
  });
});
