"use client";

/**
 * Guest waiting state (v2.8 Wave 2, control dial §c.3).
 *
 * In approval mode a seat pick does not take the seat — it waits for
 * the host. The guest sees THIS screen, not the map, while they wait:
 * their request only, never the queue, never a queue position, never
 * another guest. The host-set approval expectation is shown when set;
 * when it is unset the copy says so plainly instead of inventing a
 * date. The soft hold is bounded: it lasts until the host decides,
 * or until the numbers deadline, whichever comes first — and the
 * guest sees the bound.
 */
import { useLang } from "@/components/LanguageProvider";
import type { VenueTheme } from "@/lib/types";

export default function WaitingForApproval({
  request,
  approvalExpectation,
  deadlineLabel,
  theme,
  onBackToMap,
}: {
  request: { tableLabel: string; seatLabel: string };
  approvalExpectation: string | null;
  deadlineLabel?: string | null;
  /** Kept for caller compatibility; chrome no longer paints by venue theme. */
  theme: VenueTheme;
  onBackToMap?: () => void;
}) {
  const { dict } = useLang();
  void theme;
  return (
    <section className="chrome-card rise mx-auto mt-4 max-w-md p-6 text-center">
      <p className="eyebrow chrome-ink-2">{dict.waitingTitle}</p>
      <h2 className="font-extrabold tracking-tight mt-2 text-3xl">
        {dict.waitingSeat
          .replace("{table}", request.tableLabel)
          .replace("{seat}", request.seatLabel)}
      </h2>
      <p className="chrome-ink-2 mt-4 text-sm leading-relaxed">
        {approvalExpectation
          ? dict.waitingExpectation.replace("{expectation}", approvalExpectation)
          : dict.waitingSoon}
      </p>
      {deadlineLabel && (
        <p className="mt-2 text-sm font-semibold">
          {dict.waitingHeld.replace("{deadline}", deadlineLabel)}
        </p>
      )}
      {onBackToMap && (
        <button
          type="button"
          onClick={onBackToMap}
          className="chrome-btn-secondary mx-auto mt-5 flex min-h-11 items-center justify-center px-5 py-2.5 text-sm"
        >
          {dict.waitingBackToMap}
        </button>
      )}
    </section>
  );
}
