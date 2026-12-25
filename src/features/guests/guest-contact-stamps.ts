/**
 * Guest contact stamps — extracted verbatim from guests.ts
 * (file-size ratchet, final-A): the three honest "we touched /
 * they opened" timestamps. Reminder + invite stamps record the
 * host's own tap only — nothing is ever sent by the product.
 * guests.ts re-exports all three, so the feature surface (index,
 * legacy shim) is unchanged. Server-only: imports the database.
 */
import { getDb, nowIso } from "@/lib/db";

export async function markReminderSent(guestId: string): Promise<void> {
  await (await getDb()).prepare(
    `UPDATE guests SET reminder_sent_at = ?, reminder_count = reminder_count + 1 WHERE id = ?`)
    .run(nowIso(), guestId);
}

/** HN1: the host tapped WhatsApp to send this guest's invite. First
 *  tap stamps; later taps keep the first honest date. Records the
 *  host's tap only — nothing is sent by the product, ever. */
export async function markInviteSent(guestId: string): Promise<void> {
  await (await getDb()).prepare(
    `UPDATE guests SET invite_sent_at = COALESCE(invite_sent_at, ?) WHERE id = ?`)
    .run(nowIso(), guestId);
}

/** HN1: the guest opened their own link (beacon from the invite page,
 *  once per mount). Throttled to one count per 30 minutes so polls and
 *  refreshes never inflate it. Host-only fact: "link opened", and the
 *  UI never claims the guest read anything. */
export async function recordLinkOpened(guestId: string): Promise<void> {
  const now = nowIso();
  const cutoff = new Date(Date.now() - 30 * 60_000).toISOString();
  await (await getDb()).prepare(
    `UPDATE guests SET link_opened_at = COALESCE(link_opened_at, ?),
       link_last_opened_at = ?, link_open_count = link_open_count + 1
     WHERE id = ? AND (link_last_opened_at IS NULL OR link_last_opened_at < ?)`)
    .run(now, now, guestId, cutoff);
}
