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
import { eyebrowGold, type VenueTheme } from "@/lib/types";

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
  theme: VenueTheme;
  onBackToMap?: () => void;
}) {
  const { dict } = useLang();
  return (
    <section className="rise mt-4 text-center">
      <p className="eyebrow" style={{ color: eyebrowGold(theme) }}>
        {dict.waitingTitle}
      </p>
      <h2 className="font-extrabold tracking-tight mt-2 text-3xl">
        {dict.waitingSeat
          .replace("{table}", request.tableLabel)
          .replace("{seat}", request.seatLabel)}
      </h2>
      <p className="mt-4 text-sm opacity-80">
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
          className="pill-action mx-auto mt-4 flex min-h-11 items-center justify-center rounded-full border px-5 py-2.5 text-sm font-bold"
          style={{ borderColor: `${theme.gold}99`, color: eyebrowGold(theme) }}
        >
          {dict.waitingBackToMap}
        </button>
      )}
    </section>
  );
}
