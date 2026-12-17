/**
 * AI organizer-query phrasing flag — shared leaf (activation
 * round, 2026-12-17). Default ON (unset or exact "on"): the
 * model only rewords the deterministic cited body, the rewrite
 * is accepted only on exact numeric/name/language validation,
 * and every failure falls back to the template answer
 * (src/features/ai/query-phrasing.ts) — so default-on cannot
 * invent a number or block an answer. It still needs a provider
 * key present and stays budget-shed upstream; no key = template.
 * Explicit off/0/false (or any typo) disables: fail toward zero
 * model cost.
 */
export function aiOrgQueryPhrasingEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const v = env.AI_ORG_QUERY_PHRASING;
  return v === undefined || v === "on";
}
