/**
 * Pricing — the ONE source every price surface reads (access
 * slice 6, W2-11 price half; slice C §5.4/§11 check 6: one
 * number, everywhere).
 *
 * Two scopes live here and must never be confused:
 * 1. PRICING_TIERS below: internal organizer guest-cap tiers
 *    (caps 120/300/600, legacy USD bands from 2026-12-12). They
 *    size an activation pass; they are NOT the couple ladder
 *    and NOT a public price promise.
 * 2. COUPLE_TEST_BANDS: the public hybrid shape Shady approved
 *    2026-12-21 — couples pay once per occasion inside EGP test
 *    bands, organizers per event, venues/planners by
 *    subscription only after a free pilot. Test bands are not
 *    final prices: the exact amount is confirmed with the host
 *    before money moves, and the activation code records what
 *    was actually paid (price_minor/currency, server-written).
 *    No band gates a feature in code — entry/complete describe
 *    the scope of a night, every capability stays an opt-in.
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
 *  another currency are recorded as paid and not band-checked:
 *  EGP is now the manual-first currency, but organizer per-event
 *  amounts legitimately sit outside the couple test bands, so no
 *  band here may reject them — the operator confirms the exact
 *  amount with the host before issuing, never a silent rate. */
export function priceWithinBand(
  tier: PricingTier,
  priceMinor: number,
  currency: string,
): boolean {
  if (currency !== tier.currency) return priceMinor > 0;
  return priceMinor >= tier.priceMinMinor && priceMinor <= tier.priceMaxMinor;
}

/** Public couple ladder (approved 2026-12-21): EGP test bands
 *  per occasion, Complete is the headline. Exact amount inside
 *  the band is confirmed before payment; no feature gate in
 *  code is keyed to a band. */
export const COUPLE_TEST_BANDS = [
  { id: "entry", minEgp: 599, maxEgp: 799, headline: false },
  { id: "complete", minEgp: 1499, maxEgp: 2499, headline: true },
] as const;

/** Manual-first payment channels (approved 2026-12-21): a
 *  person confirms the money arrived, then activation follows.
 *  A card gateway comes later, only when volume justifies it —
 *  no gateway/checkout claim may be made from this leaf. */
export const MANUAL_FIRST_CHANNELS = ["instapay", "vodafone-cash"] as const;
