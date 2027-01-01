"use client";

/**
 * Locked-edit consequence sheet (Wave 4 Slice 1, atlas W4-03):
 * before a hall edit with bookings applies, the host sees exactly
 * who keeps their seat, who is released, and the print / catering
 * / door work it creates — then applies or keeps the current map.
 * Nothing here writes; the plan comes from the server preview.
 */
import { useLang } from "@/components/LanguageProvider";
import type { LayoutConsequences } from "@/lib/shared/layout-consequences";

export default function LayoutConsequenceSheet({
  plan,
  busy,
  onApply,
  onCancel,
}: {
  plan: LayoutConsequences;
  busy: boolean;
  onApply: () => void;
  onCancel: () => void;
}) {
  const { dict } = useLang();
  const catering = Object.entries(plan.cateringReleased);
  return (
    <section
      aria-label={dict.consequenceTitle}
      className="mt-4 rounded-2xl border-2 p-5"
      style={{ borderColor: "var(--chrome-danger)" }}
    >
      <h3 className="font-serif text-xl font-semibold">{dict.consequenceTitle}</h3>
      <p className="mt-1 text-sm chrome-ink-2">{dict.consequenceWhat}</p>
      <ul className="mt-3 space-y-2 text-sm">
        <li>{dict.consequenceKept.replace("{count}", String(plan.kept.length))}</li>
        <li>
          {dict.consequenceCapacity
            .replace("{before}", String(plan.capacityBefore))
            .replace("{after}", String(plan.capacityAfter))}
        </li>
        <li>
          {dict.consequenceCards.replace(
            "{count}", String(plan.placeCardsToReprint),
          )}
        </li>
        {catering.length > 0 && (
          <li>
            {dict.consequenceCatering}{" "}
            {catering.map(([meal, n]) => `${meal} × ${n}`).join(" · ")}
          </li>
        )}
        <li>
          {dict.consequenceDoor.replace("{count}", String(plan.doorReleased))}
        </li>
      </ul>
      {plan.released.length > 0 ? (
        <div className="mt-3">
          <p className="text-sm font-bold">{dict.consequenceReleased}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {plan.released.map((b) => (
              <li key={`${b.guestId}-${b.tableLabel}-${b.seatLabel}`}>
                {b.guestName} — <span dir="ltr">{b.tableLabel} · {b.seatLabel}</span>
                {b.meal ? ` · ${b.meal}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-3 text-sm font-semibold">{dict.consequenceNoneReleased}</p>
      )}
      <p className="mt-3 text-sm chrome-ink-2">{dict.consequenceVersion}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onApply}
          className="btn-primary rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          {dict.consequenceApply}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
        >
          {dict.consequenceCancel}
        </button>
      </div>
    </section>
  );
}
