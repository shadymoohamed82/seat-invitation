/**
 * Applied-suggestion notice (check12 slice A): extracted verbatim
 * from useDashboard.ts, which re-exports these names so its public
 * surface is unchanged.
 */
import type { Dict } from "@/lib/i18n-client";
import { noticeForCode, type ErrorNoticePayload } from "@/lib/error-ui";

/**
 * One seat of an applied suggestion — what the assign call for that
 * seat actually did. The dashboard has no atomic bulk-assign API (the
 * assign endpoint seats one guest on one seat), so a suggestion is
 * applied seat by seat and the honest result is the per-seat list.
 */
export interface ApplySeatAttempt {
  /** Seat label as shown on the suggestion row, e.g. "T-01 · 3". */
  label: string;
  ok: boolean;
  /** Registry code from the failure body, when the server sent one. */
  code?: string;
  /** HTTP status of the attempt; 0 means the request never reached
   * the server (offline / unreachable). */
  status?: number;
}

/**
 * The notice for an applied suggestion — pure, so the UI error
 * behaviour is testable without a browser (see
 * tests/ui-error-behavior.test.ts).
 *
 * - Every seat applied → null: silent success, as before. Nothing
 *   is shown, because nothing failed.
 * - Nothing applied → the shared noticeForCode copy for the first
 *   failure, unchanged: the host gets WHAT / WHY / WHAT NEXT for the
 *   failure kind (taken seat, rate limit, host gate, …).
 * - Some applied, some failed → a PARTIAL notice, never a success:
 *   the title is still the shared copy for the failure kind, but the
 *   reason names the seats that WERE seated and the seats that were
 *   NOT, so the host never has to guess which half happened. The
 *   generic reason ("Nothing was saved") is deliberately NOT reused
 *   here — it would be false when seats were seated.
 *
 * Seat labels are venue data (numbers/labels), so they read the same
 * in both languages; every word comes from the dictionary, so the
 * language-purity rule holds. A dedicated partial-success dictionary
 * key would read better than reusing `bulkApplied` — that is a
 * follow-up for the i18n owner, not this fix.
 */
export function applySuggestionNotice(
  dict: Dict,
  attempts: ApplySeatAttempt[],
): ErrorNoticePayload | null {
  const failures = attempts.filter((a) => !a.ok);
  if (failures.length === 0) return null;
  const first = failures[0];
  const base = noticeForCode(dict, first.code, first.status ?? 0);
  const applied = attempts.filter((a) => a.ok).map((a) => a.label);
  if (applied.length === 0) return base;
  return {
    title: base.title,
    reason: `${dict.bulkApplied} ${applied.join(", ")} — ${failures.map((a) => a.label).join(", ")}`,
    action: base.action,
  };
}
