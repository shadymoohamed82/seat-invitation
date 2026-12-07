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
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.mealOptions}</h2>
      {event.numbersDeadline && (
        <p className="mt-1 text-sm opacity-70">
          {dict.numbersDeadline}:{" "}
          <bdi>{new Date(event.numbersDeadline).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}</bdi>
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {event.mealOptions.map((meal) => (
          <span
            key={meal}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${theme.gold}66` }}
          >
            {mealDisplayName(event.mealOptions, event.mealOptionsAr, meal, lang)}:{" "}
            <span dir="ltr">{stats.meals[meal] ?? 0}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
