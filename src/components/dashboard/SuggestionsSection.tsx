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
    <section
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-2xl font-semibold">{dict.suggestions}</h2>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
          style={{ borderColor: `${theme.gold}88` }}
        >
          {dict.getSuggestions}
        </button>
      </div>
      {/* One line saying what a suggestion does — "Get suggestions"
          on its own doesn't tell a first-time host what will happen. */}
      <p className="mt-1 text-sm opacity-70">{dict.suggestionsWhat}</p>
      {suggestions.length === 0 ? (
        <p className="mt-2 text-sm opacity-70">{dict.noSuggestions}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {suggestions.map((s) => (
            <li
              key={s.guestId}
              className="flex items-center justify-between gap-3 rounded-xl bg-black/5 p-3 text-sm"
            >
              <span>
                <strong>{s.guestName}</strong>
                {s.group ? <span className="opacity-70"> · {s.group}</span> : null} →{" "}
                {s.tableLabel} ·{" "}
                <span dir="ltr">{s.seatLabels.join(", ")}</span>
              </span>
              <button
                type="button"
                onClick={() => onApply(s)}
                className="rounded-full px-3 py-1.5 text-xs font-bold"
                style={{ background: theme.gold, color: "#2A1D13" }}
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
