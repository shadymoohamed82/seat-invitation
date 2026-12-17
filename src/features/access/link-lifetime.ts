/**
 * Link-lifetime enforcement (market2 slice A) — server gate.
 *
 * Policy lives in the shared leaf (self-serve-journey): keepsake
 * view for good, family celebrations ~1 year, company/conference
 * 30 days, host-controlled never auto-closes; replies and the
 * door close the day after the event for every persona.
 *
 * Safety shape, same discipline as the access lock:
 * - LINK_LIFETIME_MODE unset = enforce (default since the
 *   activation round): refuse past the close. Shadow: evaluate +
 *   log would-blocks, block nothing. Explicit off = rollback,
 *   no database read, zero behaviour change.
 * - Grandfathered events (migration 037 default 1: everything
 *   that existed before this code, plus any writer that does not
 *   name the column) are NEVER refused — no sudden lockout.
 * - Demo exempt; missing event not gated here (the route's own
 *   404/tombstone answers stand, IDOR surface unchanged); a bad
 *   stored date never blocks (fail toward the live night).
 * - Guest/door refusals are calm and carry no price, lock or
 *   registration wording. Host surfaces are not gated here: the
 *   organizer always keeps their event and report.
 * - An enforce refusal is audited once per event+action per day
 *   (detail = action only) so a stale link cannot flood the
 *   trail; audit failure never changes the answer.
 */
import type { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { recordAudit } from "@/lib/audit";
import { getDb, row } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { logWarn } from "@/lib/logger";
import { linkLifetimeMode } from "@/lib/shared/link-lifetime-mode";
import {
  doorClosesAt,
  linkClosesAt,
  repliesCloseAt,
} from "@/lib/shared/self-serve-journey";

export type LinkLifetimeAction = "guest_view" | "guest_reply" | "door";

export interface LinkLifetimeDecision {
  allowed: boolean;
  reason:
    | "open"
    | "closed"
    | "grandfathered"
    | "demo"
    | "not-found"
    | "bad-date"
    | "no-auto-close";
  closesAt: Date | null;
}

interface EventRow {
  date: string;
  event_type: string | null;
  link_lifetime_grandfathered: number | null;
}

function closesAtFor(action: LinkLifetimeAction, ev: EventRow): Date | null {
  if (action === "guest_view") return linkClosesAt(ev.date, ev.event_type);
  if (action === "guest_reply") return repliesCloseAt(ev.date, ev.event_type);
  return doorClosesAt(ev.date);
}

/** Pure-read verdict for one attempted action at `now`. */
export async function evaluateLinkLifetime(input: {
  eventId: string;
  action: LinkLifetimeAction;
  now?: Date;
}): Promise<LinkLifetimeDecision> {
  if (input.eventId === DEMO_EVENT_ID) {
    return { allowed: true, reason: "demo", closesAt: null };
  }
  const ev = row<EventRow>(
    await (await getDb())
      .prepare(
        `SELECT date, event_type, link_lifetime_grandfathered
         FROM events WHERE id = ?`,
      )
      .get(input.eventId),
  );
  if (!ev) return { allowed: true, reason: "not-found", closesAt: null };
  // Absent/NULL marker (pre-037 shape) reads grandfathered: the
  // safe direction is never to lock out an existing night.
  if (ev.link_lifetime_grandfathered !== 0) {
    return { allowed: true, reason: "grandfathered", closesAt: null };
  }
  const closesAt = closesAtFor(input.action, ev);
  if (!closesAt) {
    const badDate = Number.isNaN(new Date(ev.date).getTime());
    return {
      allowed: true,
      reason: badDate ? "bad-date" : "no-auto-close",
      closesAt: null,
    };
  }
  const now = input.now ?? new Date();
  return now.getTime() < closesAt.getTime()
    ? { allowed: true, reason: "open", closesAt }
    : { allowed: false, reason: "closed", closesAt };
}

async function auditBlockOnce(
  eventId: string,
  action: LinkLifetimeAction,
  now: Date,
): Promise<void> {
  try {
    // Dedupe window is wall-clock: recordAudit stamps real time,
    // so an injected evaluation `now` must not move the window.
    void now;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const existing = row<{ n: number }>(
      await (await getDb())
        .prepare(
          `SELECT COUNT(*) AS n FROM audit_log
           WHERE event_id = ? AND action = 'link_lifetime_blocked'
             AND detail = ? AND created_at >= ?`,
        )
        .get(eventId, action, since),
    );
    if ((existing?.n ?? 0) === 0) {
      await recordAudit(eventId, "link_lifetime_blocked", "system", action);
    }
  } catch {
    // The refusal stands whether or not the trail write lands.
  }
}

/**
 * Gate one guest/door action. Returns a refusal response, or
 * null to proceed. Flag off = null with no database read.
 */
export async function gateLinkLifetime(input: {
  eventId: string;
  action: LinkLifetimeAction;
  now?: Date;
}): Promise<NextResponse | null> {
  const mode = linkLifetimeMode();
  if (mode === "off") return null;
  let decision: LinkLifetimeDecision;
  try {
    decision = await evaluateLinkLifetime(input);
  } catch (err) {
    // A gate error must never break a live night in shadow, and
    // in enforce it fails toward the guest (the close is a
    // lifetime policy, not a credential check — auth stands
    // separately and is unaffected).
    logWarn("link_lifetime_gate_error", {
      message: err instanceof Error ? err.message : "unknown",
      meta: { eventId: input.eventId, action: input.action },
    });
    return null;
  }
  if (decision.allowed) return null;
  if (mode === "shadow") {
    logWarn("link_lifetime_would_block", {
      meta: {
        eventId: input.eventId,
        action: input.action,
        closesAt: decision.closesAt?.toISOString() ?? null,
      },
    });
    return null;
  }
  await auditBlockOnce(input.eventId, input.action, input.now ?? new Date());
  if (input.action === "guest_view") {
    return errorResponse(
      "This invitation link has closed — please check with the host.",
      410,
      "LINK_CLOSED",
    );
  }
  if (input.action === "guest_reply") {
    return errorResponse(
      "Replies for this event have closed — please check with the host.",
      409,
      "REPLIES_CLOSED",
    );
  }
  return errorResponse(
    "This event is finished — check-in is closed.",
    409,
    "EVENT_FINISHED",
  );
}
