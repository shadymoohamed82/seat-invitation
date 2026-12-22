"use client";

/**
 * Meal counts (dashboard). Names are shown in the host's language:
 * the Arabic name the host entered at creation (or in Settings),
 * falling back to the English name when there is none.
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
      className="card-admin mt-6 p-4"
    >
      <h2 className="text-base font-bold">{dict.mealOptions}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.mealCountsUnit}</p>
      {event.numbersDeadline && (
        <p className="mt-1 text-sm chrome-ink-2">
          {dict.numbersDeadline}:{" "}
          <bdi>{new Date(event.numbersDeadline).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}</bdi>
        </p>
      )}
      <p data-meals-line className="mt-2 text-[20px] font-semibold leading-snug">
        {event.mealOptions
          .map((meal) => `${mealDisplayName(event.mealOptions, event.mealOptionsAr, meal, lang)} ${stats.meals[meal] ?? 0}`)
          .join(" · ")}
      </p>
    </section>
  );
}
