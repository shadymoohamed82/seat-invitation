"use client";

/**
 * Meal counts (dashboard). Names are shown in the host's language:
 * the Arabic name the host entered at creation (or in Settings),
 * falling back to the English name when there is none.
 *
 * Design40 S2: one quiet line (the catering-freeze disclosure sits
 * directly under it — together they are the room's one meals row),
 * not a card with a 20px number competing with the verdict. The
 * unit is named on the line; counts appear here once.
 */
import { useLang } from "@/components/LanguageProvider";
import { mealDisplayName } from "@/lib/i18n-client";
import type { Event, VenueTheme } from "@/lib/types";
import type { DashboardStats } from "./StatsSection";

export default function MealCounts({
  event,
  stats,
  theme,
}: {
  event: Event;
  stats: DashboardStats;
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  // Phase 3 (M5): no meals, no meal counts — the section hides
  // entirely instead of rendering an empty chip row + heading.
  // (The hook above runs first: hooks never sit behind a return.)
  if (event.mealOptions.length === 0) return null;
  // v1.5 (P0-2): the card below uses the venue's surface, not fixed
  // white — ivory text on white was unreadable on Summit Hall.
  return (
    <section
      id="meals"
      className="mt-6 border-t pt-4"
      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
    >
      <p data-meals-line className="text-sm leading-relaxed">
        <strong>{dict.mealOptions}:</strong>{" "}
        {event.mealOptions
          .map((meal) => `${mealDisplayName(event.mealOptions, event.mealOptionsAr, meal, lang)} ${stats.meals[meal] ?? 0}`)
          .join(" · ")}{" "}
        <span className="chrome-ink-2">({dict.mealCountsUnit})</span>
      </p>
      {event.numbersDeadline && (
        <p className="mt-1 text-sm chrome-ink-2">
          {dict.numbersDeadline}:{" "}
          <bdi>{new Date(event.numbersDeadline).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}</bdi>
        </p>
      )}
    </section>
  );
}
