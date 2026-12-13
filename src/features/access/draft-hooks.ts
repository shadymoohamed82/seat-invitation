/**
 * Access feature — draft hooks for the screens slice (slice 2,
 * slice C §6). Data/hooks only: badge, watermark, preview
 * labelling and cap honesty are rendered by the dashboard owner
 * from these fields, never re-derived in a component. Guests and
 * the door never see any of this; it is host-surface data.
 */
import { getDb, row } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { DRAFT_GUEST_HARD_CAP } from "@/lib/shared/access-mode";
import { countBillableGuests } from "@/lib/shared/billable-guests";

/** Anti-abuse ceiling on a draft's billable seats (slice A §1.2).
 *  Defined in the shared leaf (slice 3 asserts it inside
 *  guests-feature transactions); re-exported for the screens. */
export { DRAFT_GUEST_HARD_CAP };

/** Pass guest caps by package (decided 2026-12-12). The fitting
 *  cap for a draft is the smallest package that covers it. */
export const PASS_GUEST_CAPS = [120, 300, 600] as const;

export interface DraftHooks {
  eventId: string;
  /** Event still unpublished (demo/published/missing: false). */
  isDraft: boolean;
  /** Twin/preview watermark ("Preview") while draft. */
  watermark: boolean;
  draftGuestHardCap: number;
  billableGuests: number;
  /** Smallest pass cap covering the current billable count, or
   *  null when the draft outgrows every package (operator raises
   *  a cap, slice 4) — said before payment, never discovered. */
  fittingPassCap: number | null;
}

export async function getDraftHooks(eventId: string): Promise<DraftHooks> {
  const base = {
    eventId,
    draftGuestHardCap: DRAFT_GUEST_HARD_CAP,
    billableGuests: 0,
    fittingPassCap: PASS_GUEST_CAPS[0] as number,
  };
  if (eventId === DEMO_EVENT_ID) {
    return { ...base, isDraft: false, watermark: false };
  }
  const db = await getDb();
  const event = row<{ published_at: string | null }>(
    await db.prepare(`SELECT published_at FROM events WHERE id = ?`).get(eventId),
  );
  const isDraft = event !== undefined && event.published_at === null;
  const billable = await countBillableGuests(db, eventId);
  const fitting = PASS_GUEST_CAPS.find((cap) => cap >= billable) ?? null;
  return {
    ...base,
    isDraft,
    watermark: isDraft,
    billableGuests: billable,
    fittingPassCap: fitting,
  };
}
