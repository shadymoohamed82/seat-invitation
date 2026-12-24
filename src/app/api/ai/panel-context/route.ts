/**
 * GET /api/ai/panel-context — assistant panel visibility + scope
 * facts (2026-12-11). Always HTTP 200, so it leaks nothing: any
 * caller who may not see the icon gets `{ visible: false }` with no
 * reason attached.
 *
 * - `?eventId=` → authorizeEvent(req, eventId, "ai") (GET, not
 *   mutating). Host → `{ visible: true, scopeKind: "event" |
 *   "demo", eventId, eventName, eventDate, callerRole: "host",
 *   capabilities, awaiting, daysToGo, isDemo }`. Deputy /
 *   anonymous / wrong event → `{ visible: false, capabilities:
 *   all false }` (no AI for deputies in v1, D-AI7). The demo is
 *   visible to any visitor (writing on the demo is enabled,
 *   D-AI6) with capabilities `{ writing: true, query: false,
 *   create: false }` and NO awaiting/daysToGo: the suggestion
 *   dot/line is a counts surface and organizer query is off on
 *   the demo, so sample counts never feed it (W2-10 honesty).
 * - no eventId → the signed-in account (`/home`, `/events/new`):
 *   `{ visible: true, scopeKind: "account", capabilities: all
 *   true }`, else `{ visible: false, capabilities: all false }`.
 *
 * `capabilities` is the exact set the icon/panel may promise:
 * writing (drafts), query (ask about guests/counts), create
 * (the creation flow may be offered — a secret-link host gets
 * the sign-in funnel, the demo never gets the chip, D-EC6).
 * `eventId` echoes the scope so the shell can refuse a stale
 * context from another event (deputy/door navigation).
 *
 * `awaiting` is the INVITED-people count from `eventStats` and
 * `daysToGo` is the shared calendar-day count to the event date
 * (src/lib/shared/days-to-go.ts — the same helper the dashboard
 * headline reads, so panel and dashboard always agree) — the
 * suggestion line/dot derive from these two numbers, never from a
 * dedicated suggestion endpoint (UX-NOTES §8.10). This is the
 * visibility gate, not a dot-only fetch.
 */
import { NextRequest } from "next/server";
import { authorizeEvent, resolveAccountSession } from "@/lib/auth-middleware";
import { eventStats } from "@/features/events";
import { getEvent } from "@/features/events";
import { enforceRateLimit, json } from "@/lib/api";
import { daysToGo } from "@/lib/shared/days-to-go";
import { buildProducerCards } from "@/lib/shared/night-producer";
import {
  cateringDiff, cateringSnapshot, eventPhase, type CateringSnapshot,
} from "@/lib/shared/host-calm";
import { getDb, rows } from "@/lib/db";

// Icon honesty: `query` (organizer data-query, Stage 3, slice 4)
 // is built for host event + account scopes; demo stays false
 // (sample counts never feed it), deputy/anonymous get no panel.
 // `producer` is the deterministic night-producer
 // cards (host event scope only; never the demo's sample counts).
const NO_CAPABILITIES = { writing: false, query: false, create: false, producer: false, design: false };

export async function GET(req: NextRequest) {
  // Hard-A: this read scans the guest table for producer counts;
  // it was the one host read with no rate limit.
  const limited = await enforceRateLimit(req, "read", "ai-panel-context");
  if (limited) return json({ visible: false, capabilities: NO_CAPABILITIES });
  const eventId = req.nextUrl.searchParams.get("eventId");
  if (eventId) {
    const auth = await authorizeEvent(req, eventId, "ai");
    if (!auth.ok) return json({ visible: false, capabilities: NO_CAPABILITIES });
    const caller = auth.caller;
    const isDemo = caller.via === "demo";
    const event = await getEvent(eventId);
    if (!event) return json({ visible: false, capabilities: NO_CAPABILITIES });
    if (isDemo) {
      return json({
        visible: true,
        scopeKind: "demo",
        eventId,
        eventName: event.name,
        eventDate: event.date,
        callerRole: "host",
        capabilities: { writing: true, query: false, create: false, producer: false, design: false },
        isDemo,
      });
    }
    const stats = await eventStats(eventId);
    // Night producer needs-you count: the same pure rules the
    // dashboard cards render, from named columns only. The robot
    // dot appears only while a real verb exists (Slice 5).
    const db = await getDb();
    const guestRows = rows<Record<string, unknown>>(
      await db.prepare(
        `SELECT g.status, g.approved, g.is_vip, g.is_walkin, g.waitlist_at,
                g.checked_in_at, g.party_size, g.meal,
                (SELECT COUNT(*) FROM seats s WHERE s.booked_by_guest_id = g.id AND s.event_id = g.event_id) AS seat_count
         FROM guests g WHERE g.event_id = ?`,
      ).all(eventId),
    );
    // Slice J gap 1 (merge fix): seat requests + catering freeze are
    // real reads, not zeros — the strip count must not understate
    // the dashboard inbox. Two bounded queries, same pure helpers
    // ProducerCards renders with.
    const seatRow = await db.prepare(
      `SELECT COUNT(*) AS n FROM seat_hold_requests
       WHERE event_id = ? AND status = 'pending'`,
    ).get(eventId);
    const seatRequests = Number(seatRow?.n ?? 0);
    const freezeRow = await db.prepare(
      `SELECT snapshot_json FROM event_catering_freeze WHERE event_id = ?`,
    ).get(eventId);
    let cateringDiffRows = 0;
    let cateringCoversDelta = 0;
    if (freezeRow?.snapshot_json) {
      try {
        const frozen = JSON.parse(String(freezeRow.snapshot_json)) as CateringSnapshot;
        const hasSeating = guestRows.some((r) => Number(r.seat_count ?? 0) > 0);
        const current = cateringSnapshot(
          guestRows.map((r) => ({
            status: String(r.status),
            partySize: Number(r.party_size ?? 1),
            meal: (r.meal as string | null) ?? null,
            seats: Array.from({ length: Number(r.seat_count ?? 0) }, () => ({})),
          })) as never,
          hasSeating,
        );
        cateringDiffRows = cateringDiff(frozen, current).length;
        cateringCoversDelta = current.covers - frozen.covers;
      } catch { /* a malformed freeze never breaks the panel */ }
    }
    const now = new Date();
    const start = new Date(event.date).getTime();
    const producerNeeds = buildProducerCards({
      phase: eventPhase(event.date, now),
      daysToGo: daysToGo(event.date),
      minutesSinceStart: Number.isNaN(start) ? null : (now.getTime() - start) / 60_000,
      guests: guestRows.map((r) => ({
        status: String(r.status),
        approved: Boolean(r.approved), // samples exist only on the demo, where producer is off above
        isVip: Boolean(r.is_vip), isWalkin: Boolean(r.is_walkin),
        waitlistAt: (r.waitlist_at as string | null) ?? null,
        checkedInAt: (r.checked_in_at as string | null) ?? null,
        partySize: Number(r.party_size ?? 1),
      })),
      seatRequests, cateringDiffRows, cateringCoversDelta, now,
    }).length;
    return json({
      visible: true,
      scopeKind: "event",
      eventId,
      eventName: event.name,
      eventDate: event.date,
      callerRole: "host",
      // S4 design taste: launch-4 occasions only (the design
      // document vocabulary); legacy labels keep their editor and
      // teddy never promises what the directions route would refuse.
      capabilities: {
        writing: true, query: true, create: true, producer: true,
        design: ["wedding", "engagement", "birthday", "graduation"]
          .includes(event.eventType ?? ""),
      },
      awaiting: stats.pending,
      daysToGo: daysToGo(event.date),
      producerNeeds,
      isDemo,
    });
  }
  const session = await resolveAccountSession(req);
  if (!session) return json({ visible: false, capabilities: NO_CAPABILITIES });
  return json({
    visible: true,
    scopeKind: "account",
    eventId: null,
    capabilities: { writing: true, query: true, create: true, producer: false, design: true },
  });
}
