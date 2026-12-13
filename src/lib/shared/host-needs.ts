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
/** Pending-only queue: not-sent first, then opened (warmest), sent, reminded. */
export function sendQueue<T extends ChaseGuest>(guests: T[]): T[] {
  return guests
    .filter((g) => g.status === "INVITED" && g.approved && !g.isSample)
    .sort((a, b) => RANK[chaseState(a)] - RANK[chaseState(b)] || a.name.localeCompare(b.name));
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
