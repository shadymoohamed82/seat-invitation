/**
 * Guest row -> Guest mapping. Its own leaf so guests.ts and
 * guest-rename.ts share it without an import cycle (R6).
 */
import type { Guest } from "@/lib/types";
import { isHallSectionId } from "@/lib/shared/hall-sections";
import { resolveGuestCredentials } from "@/lib/guest-credentials";

export function mapGuest(r: Record<string, unknown>): Guest {
  let answers: Record<string, string> | null = null;
  const rawAnswers = r.answers as string | null;
  if (rawAnswers) {
    try {
      answers = JSON.parse(rawAnswers) as Record<string, string>;
    } catch {
      answers = null;
    }
  }
  return {
    id: r.id as string,
    eventId: r.event_id as string,
    name: r.name as string,
    partySize: r.party_size as number,
    // Derived credentials recompute here (legacy plaintext passes
    // through during the transition) — see guest-credentials.ts.
    ...resolveGuestCredentials(r),
    status: r.status as Guest["status"],
    meal: (r.meal as string | null) ?? null,
    note: (r.note as string | null) ?? null,
    mode: r.mode as Guest["mode"],
    // v2.12 (Wave 3, Worker C): a database migrated with only 000
    // (migration tests) has no such column — SELECT * simply omits
    // it, so false is the honest read there (same pattern as
    // ownerAccountId on the event).
    isVip: (r.is_vip as number | null) === 1,
    // Living Demo (migration 020): a database migrated with only
    // 019 or earlier has no such column — SELECT * simply omits
    // it, so false is the honest read there (the is_vip precedent).
    isSample: (r.is_sample as number | null) === 1,
    source: r.source as Guest["source"],
    isWalkin: (r.is_walkin as number | null) === 1,
    waitlistAt: (r.waitlist_at as string | null) ?? null,
    approved: (r.approved as number) === 1,
    reminderSentAt: (r.reminder_sent_at as string | null) ?? null,
    inviteSentAt: (r.invite_sent_at as string | null) ?? null,
    linkOpenedAt: (r.link_opened_at as string | null) ?? null,
    linkOpenCount: (r.link_open_count as number | null) ?? 0,
    reminderCount: (r.reminder_count as number | null) ?? 0,
    checkedInAt: (r.checked_in_at as string | null) ?? null,
    createdAt: r.created_at as string,
    phone: (r.phone as string | null) ?? null,
    group: (r.group_name as string | null) ?? null,
    answers,
    accessRequest: (r.access_request as "entrance" | "step-free" | null) ?? null,
    sectionId: isHallSectionId(r.section_id) ? r.section_id : null,
  };
}
