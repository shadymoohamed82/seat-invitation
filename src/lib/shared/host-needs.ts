/**
 * Host needs HN1 + HN3 — pure leaf (client-safe, no server imports).
 *
 * HN1 chasing: the host works a queue, not a spreadsheet. A guest is
 * in the queue ONLY while pending (INVITED, approved, real — never a
 * sample, never confirmed/declined, never waiting approval: chasing
 * any of those would nag the wrong person). States are honest facts
 * the product actually knows: the host tapped WhatsApp to send
 * (inviteSentAt), the guest's link was opened (linkOpenedAt — opened,
 * never claimed "read"), the host tapped a reminder (reminderCount).
 * There is NO sender here and none anywhere in this feature: every
 * message is a wa.me link the host taps and sends themselves.
 *
 * HN3 night report: the morning-after page from data already held —
 * invited/confirmed/arrived/no-show (named, for Monday follow-up),
 * meals as SERVED (arrived guests only, by party size), peak arrival
 * hour. Sample guests never count.
 */
export interface ChaseGuest {
  id: string; name: string; status: string; approved: boolean;
  isSample: boolean; partySize: number; meal: string | null;
  inviteSentAt: string | null; linkOpenedAt: string | null;
  reminderSentAt: string | null; reminderCount: number;
  checkedInAt: string | null;
}
export type ChaseState = "not-sent" | "sent" | "opened" | "reminded";
export function chaseState(g: ChaseGuest): ChaseState {
  if (g.reminderCount > 0 || g.reminderSentAt) return "reminded";
  if (g.linkOpenedAt) return "opened";
  if (g.inviteSentAt) return "sent";
  return "not-sent";
}
const RANK: Record<ChaseState, number> = { "not-sent": 0, opened: 1, sent: 2, reminded: 3 };

/** The fields the awaiting partition reads. ChaseGuest/GuestView satisfy it;
 *  approved/isSample may be absent on older fixtures (absent = approved, real). */
export interface AwaitingGuest {
  status: string; approved?: boolean; isSample?: boolean;
}
/** Chaseable = still INVITED, approved, and a real guest — the ONE
 *  predicate behind the send queue, needs-you, badges and producer. */
export function isChaseable(g: AwaitingGuest): boolean {
  return g.status === "INVITED" && g.approved !== false && !g.isSample;
}
/** Waiting for the host's approval — the ONE predicate, matching
 *  server eventStats.pendingApproval exactly: unapproved and still
 *  INVITED or CONFIRMED. A guest who DECLINED (or already ARRIVED)
 *  while unapproved waits for nobody; counting them anywhere made
 *  the Guests summary/filter/row offer an Approve for a person who
 *  said no, while Home/Needs-you correctly showed nothing. Sample
 *  guests never wait. Every organizer surface uses this, never a
 *  local approved===false filter. */
export function isWaitingApproval(g: AwaitingGuest): boolean {
  return !g.isSample && g.approved === false &&
    (g.status === "INVITED" || g.status === "CONFIRMED");
}
export interface AwaitingReply<T> {
  /** Real approved guests still to chase (the send queue, ranked). */
  chaseable: T[];
  /** Demo sample guests still INVITED: counted in the demo's stats
   *  (with their note) but never chased, approved or nagged about. */
  sampleAwaiting: T[];
  /** Real guests INVITED but not yet approved: the host's next verb
   *  is approve, never remind. */
  waitingApproval: T[];
}
/**
 * The one awaiting truth (2026-12-14): every INVITED guest lands in
 * exactly one bucket, so the awaiting count, needs-you and the send
 * queue can never contradict each other. Before this, stats/badges/
 * inbox counted sample + unapproved INVITED guests while the queue
 * (correctly) excluded them — the demo showed 4 awaiting beside
 * "Everyone has replied — nothing to chase" and Send queue (0).
 */
export function awaitingReply<T extends AwaitingGuest & Partial<ChaseGuest>>(guests: T[]): AwaitingReply<T> {
  const invited = guests.filter((g) => g.status === "INVITED");
  return {
    chaseable: invited.filter(isChaseable)
      .sort((a, b) => RANK[chaseState(a as ChaseGuest)] - RANK[chaseState(b as ChaseGuest)]
        || (a.name ?? "").localeCompare(b.name ?? "")),
    sampleAwaiting: invited.filter((g) => g.isSample),
    waitingApproval: invited.filter(isWaitingApproval),
  };
}
/** Pending-only queue: not-sent first, then opened (warmest), sent, reminded. */
export function sendQueue<T extends ChaseGuest>(guests: T[]): T[] {
  return awaitingReply(guests).chaseable;
}
export type QueueEmptyReason = "no-guests" | "samples-only" | "all-replied" | "filter-empty";
/** Why the queue list is empty, honestly — or null when it is not.
 *  "Everyone has replied" is only true when no real guest awaits and
 *  no sample awaits either; a filter that matches nobody is not a reply. */
export function queueEmptyReason(input: {
  totalGuests: number; queue: number; filtered: number;
  sampleAwaiting: number; waitingApproval: number;
}): QueueEmptyReason | null {
  if (input.filtered > 0) return null;
  if (input.queue > 0) return "filter-empty";
  if (input.waitingApproval > 0) return null; // approval rows are the list
  if (input.totalGuests === 0) return "no-guests";
  if (input.sampleAwaiting > 0) return "samples-only";
  return "all-replied";
}
export interface NightReport<T extends ChaseGuest> {
  invited: number; confirmed: number; arrived: number; arrivedHeads: number;
  declined: number; noReply: number; noShows: T[]; arrivedGuests: T[];
  mealsServed: { meal: string; count: number }[]; peakHour: number | null;
}
export function nightReport<T extends ChaseGuest>(guests: T[]): NightReport<T> {
  const real = guests.filter((g) => !g.isSample && g.approved);
  const arrivedGuests = real.filter((g) => g.checkedInAt);
  const noShows = real.filter((g) => g.status === "CONFIRMED" && !g.checkedInAt);
  const meals = new Map<string, number>();
  for (const g of arrivedGuests) if (g.meal) meals.set(g.meal, (meals.get(g.meal) ?? 0) + g.partySize);
  const hours = new Map<number, number>();
  for (const g of arrivedGuests) {
    const h = new Date(g.checkedInAt as string).getUTCHours();
    hours.set(h, (hours.get(h) ?? 0) + 1);
  }
  const peak = [...hours.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    invited: real.length,
    confirmed: real.filter((g) => g.status === "CONFIRMED").length,
    arrived: arrivedGuests.length,
    arrivedHeads: arrivedGuests.reduce((n, g) => n + g.partySize, 0),
    declined: real.filter((g) => g.status === "DECLINED").length,
    noReply: real.filter((g) => g.status === "INVITED").length,
    noShows, arrivedGuests,
    mealsServed: [...meals.entries()].map(([meal, count]) => ({ meal, count }))
      .sort((a, b) => b.count - a.count || a.meal.localeCompare(b.meal)),
    peakHour: peak ? peak[0] : null,
  };
}
