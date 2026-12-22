/**
 * Refund terms (approved 2026-12-22) — ONE rendering for
 * /pricing and /help, copy from the dictionary (trustRefund*)
 * so the two surfaces can never drift. Calm trust card, no
 * competing call to action (Waheed choice diet): the terms sit
 * below the price/how-paying answer, never beside the guest.
 * Lock off, no payment taken yet — the copy says so plainly;
 * execution is operator-manual, nothing auto-refunds or sends.
 */
import type { Dict } from "@/lib/i18n-core";

export function RefundTerms({ dict }: { dict: Dict }) {
  const lines = [
    dict.trustRefundBeforePublish,
    dict.trustRefundUnsent,
    dict.trustRefundAfterSent,
    dict.trustRefundPlatformFailure,
  ];
  return (
    <section
      id="refunds"
      className="trust-section chrome-card mt-4 scroll-mt-8 p-5 sm:p-6"
      aria-label={dict.trustRefundTitle}
    >
      <h2 className="chrome-title text-2xl">{dict.trustRefundTitle}</h2>
      <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">
        {dict.trustRefundWhat}
      </p>
      <ul className="chrome-ink-2 mt-3 list-disc space-y-2 ps-5 text-sm leading-relaxed">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
