"use client";

/** One-click seating suggestions (dashboard). */
import { useLang } from "@/components/LanguageProvider";
import type { VenueTheme } from "@/lib/types";

export interface Suggestion {
  guestId: string;
  guestName: string;
  tableLabel: string;
  seatLabels: string[];
  /** The guest's group, when the host grouped them (v2.5, B). */
  group?: string | null;
}

export default function SuggestionsSection({
  suggestions,
  onRefresh,
  onApply,
  theme,
}: {
  suggestions: Suggestion[];
  onRefresh: () => void;
  onApply: (s: Suggestion) => void;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  // v1.5 (P0-2): the card below uses the venue's surface, not fixed
  // white — ivory text on white was unreadable on Summit Hall.
  return (
    <section aria-label={dict.suggestions}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm chrome-ink-2">{dict.suggestionsWhat}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
          style={{ borderColor: `${theme.gold}88` }}
        >
          {dict.getSuggestions}
        </button>
      </div>
      {suggestions.length === 0 ? (
        <p className="mt-2 text-sm chrome-ink-2">{dict.noSuggestions}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {suggestions.map((s) => (
            <li
              key={s.guestId}
              className="flex items-center justify-between gap-3 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm"
            >
              <span>
                <strong>{s.guestName}</strong>
                {s.group ? <span className="chrome-ink-2"> · {s.group}</span> : null} →{" "}
                {s.tableLabel} ·{" "}
                <span dir="ltr">{s.seatLabels.join(", ")}</span>
              </span>
              <button
                type="button"
                onClick={() => onApply(s)}
                className="min-h-11 shrink-0 rounded-full border px-4 py-2 text-sm font-bold"
                style={{ borderColor: `${theme.gold}88` }}
              >
                {dict.apply}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
