/**
 * Pricing — the ONE source every price surface reads (access
 * slice 6, W2-11 price half; slice C §5.4/§11 check 6: one
 * number, everywhere).
 *
 * Caps 120/300/600 and bands $49–79 / $99–149 / $199–299 were
 * decided 2026-12-12. A band, not a single figure, because the
 * done-for-you setup depth varies inside it — the exact amount
 * is confirmed with the host before money moves, and the
 * activation code records what was actually paid
 * (price_minor/currency on the code + pass, server-written).
 *
 * PRICING-MODEL FLEXIBILITY (decided 2026-12-12: subscription vs
 * per-event is undecided): nothing here names a billing model.
 * A tier is "opening an event of this size costs in this band
 * today" — copy built on it must promise neither a subscription
 * nor per-event pricing forever. If the model changes, this
 * leaf is the one place that changes with it.
 *
 * Shared leaf (billable-guests precedent): the funnel screen
 * (client), the activation core (server) and any future
 * assistant answer read the same tiers without a sibling-feature
 * import. Pure data + pure functions, safe in the browser.
 * Host-surface only: guests and the door never import this.
 */

export interface PricingTier {
  /** Billable guests (seats = sum of party sizes) covered. */
  guestCap: number;
  /** Band floor/ceiling in USD minor units (cents). */
  priceMinMinor: number;
  priceMaxMinor: number;
  currency: "USD";
}

export const PRICING_TIERS: readonly PricingTier[] = [
  { guestCap: 120, priceMinMinor: 4900, priceMaxMinor: 7900, currency: "USD" },
  { guestCap: 300, priceMinMinor: 9900, priceMaxMinor: 14900, currency: "USD" },
  { guestCap: 600, priceMinMinor: 19900, priceMaxMinor: 29900, currency: "USD" },
];

/** Smallest tier covering this billable count, or null when the
 *  event outgrows every tier (said before payment, never after —
 *  the operator raises a cap by hand, slice 4). */
export function fittingTier(billableGuests: number): PricingTier | null {
  return PRICING_TIERS.find((tier) => tier.guestCap >= billableGuests) ?? null;
}

/** The tier for an exact cap, or null — activation codes are
 *  issued for a tier cap only, never an invented number. */
export function tierForCap(guestCap: number): PricingTier | null {
  return PRICING_TIERS.find((tier) => tier.guestCap === guestCap) ?? null;
}

/** Is a recorded USD amount inside this tier's band? Amounts in
 *  another currency (an EGP transfer, say) are recorded as paid
 *  and not band-checked — the band is a USD promise, conversion
 *  is the operator's human judgement, never a silent rate. */
export function priceWithinBand(
  tier: PricingTier,
  priceMinor: number,
  currency: string,
): boolean {
  if (currency !== tier.currency) return priceMinor > 0;
  return priceMinor >= tier.priceMinMinor && priceMinor <= tier.priceMaxMinor;
}
