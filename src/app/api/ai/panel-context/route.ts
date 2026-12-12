/**
 * GET /api/ai/panel-context — assistant panel visibility + scope
 * facts (2026-12-11). Always HTTP 200, so it leaks nothing: any
 * caller who may not see the icon gets `{ visible: false }` with no
 * reason attached.
 *
 * - `?eventId=` → authorizeEvent(req, eventId, "ai") (GET, not
 *   mutating). Host → `{ visible: true, scopeKind: "event" |
 *   "demo", eventName, eventDate, callerRole: "host", awaiting,
 *   daysToGo, isDemo }`. Deputy / anonymous / wrong event →
 *   `{ visible: false }`. The demo is visible to any visitor
 *   (writing on the demo is enabled, D-AI6).
 * - no eventId → the signed-in account (`/home`, `/events/new`):
 *   `{ visible: true, scopeKind: "account" }`, else
 *   `{ visible: false }`.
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
import { json } from "@/lib/api";
import { daysToGo } from "@/lib/shared/days-to-go";

export async function GET(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("eventId");
  if (eventId) {
    const auth = await authorizeEvent(req, eventId, "ai");
    if (!auth.ok) return json({ visible: false });
    const caller = auth.caller;
    const isDemo = caller.via === "demo";
    const [event, stats] = await Promise.all([
      getEvent(eventId),
      eventStats(eventId),
    ]);
    if (!event) return json({ visible: false });
    const daysToGoCount = daysToGo(event.date);
    return json({
      visible: true,
      scopeKind: isDemo ? "demo" : "event",
      eventName: event.name,
      eventDate: event.date,
      callerRole: "host",
      awaiting: stats.pending,
      daysToGo: daysToGoCount,
      isDemo,
    });
  }
  const session = await resolveAccountSession(req);
  if (!session) return json({ visible: false });
  return json({ visible: true, scopeKind: "account" });
}
