"use client";

/**
 * Settings "The evening" details card (row 5, slice 5G): name, date,
 * meals, invitation text, extra questions, theme look cards.
 * Extracted verbatim from SettingsForm (ThemeLookCard moved with its
 * only caller); the form owns all state and the save.
 */
import type { Dispatch, SetStateAction } from "react";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import type { TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import { venueName, seatNoun, guestNoun } from "@/lib/i18n-client";

/**
 * Step 8 (F P6): one theme as one mini twin map card (the StepLook
 * pattern) — the host picks the invitation's look by seeing it, not
 * by a coloured dot. The map is the event's own tables in that
 * theme; a seatless event has no tables, so the card shows the
 * theme's own colours as swatches instead. Selected = the StepLook
 * gold border + ring, plus aria-pressed.
 */
function ThemeLookCard({
  label,
  theme,
  tables,
  selected,
  onSelect,
}: {
  label: string;
  theme: VenueTheme;
  tables: TableWithSeats[] | null;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
      style={{
        borderColor: selected ? theme.gold : `${theme.gold}44`,
        background: theme.surface,
        color: theme.ink,
        boxShadow: selected
          ? `0 0 0 2px ${theme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
          : undefined,
      }}
    >
      {tables && tables.length > 0 ? (
        <div className="p-3" style={{ background: theme.bg }}>
          <SeatMap tables={tables} theme={theme} compact showLegend={false} />
        </div>
      ) : (
        <div className="flex gap-2 p-3" style={{ background: theme.bg }}>
          <span
            className="h-10 flex-1 rounded-lg border"
            style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
          />
          <span className="h-10 w-10 rounded-lg" style={{ background: theme.gold }} />
          <span className="h-10 w-10 rounded-lg" style={{ background: theme.burgundy }} />
        </div>
      )}
      <span className="block p-3">
        <span className="block font-serif text-lg font-semibold">{label}</span>
      </span>
    </button>
  );
}

export default function SettingsDetailsSection({
  theme,
  venue,
  venues,
  tables,
  previewTheme,
  name,
  setName,
  date,
  setDate,
  originalDate,
  meals,
  setMeals,
  mealCounts,
  mealDeleteArmed,
  setMealDeleteArmed,
  setRemovedMealNames,
  seatingNow,
  inviteText,
  setInviteText,
  questions,
  setQuestions,
  themeKey,
  setThemeKey,
}: {
  theme: VenueTheme;
  venue: Venue | undefined;
  venues: Venue[];
  tables: TableWithSeats[] | null;
  previewTheme: (t: VenueTheme) => VenueTheme;
  name: string;
  setName: Dispatch<SetStateAction<string>>;
  date: string;
  setDate: Dispatch<SetStateAction<string>>;
  originalDate: string;
  meals: { en: string; ar: string }[];
  setMeals: Dispatch<SetStateAction<{ en: string; ar: string }[]>>;
  mealCounts: Record<string, number>;
  mealDeleteArmed: number | null;
  setMealDeleteArmed: Dispatch<SetStateAction<number | null>>;
  setRemovedMealNames: Dispatch<SetStateAction<string[]>>;
  seatingNow: boolean;
  inviteText: string;
  setInviteText: Dispatch<SetStateAction<string>>;
  questions: string[];
  setQuestions: Dispatch<SetStateAction<string[]>>;
  themeKey: string;
  setThemeKey: Dispatch<SetStateAction<string>>;
}) {
  const { dict, lang } = useLang();
  return (
    <>
        {/* Step 8 (F P6): the Settings sections group under three
            eyebrow dividers — "The evening", "The door", "After the
            night". The evening is the event itself: name, date,
            meals, invitation, questions, look, identity, numbers
            deadline, seating, venue, place, map. */}
        <p className="eyebrow mt-8" style={{ color: theme.gold }}>
          {dict.settingsGroupEvening}
        </p>
        {/* v1.5 (P0-2): the card and every field below use the venue's
            surface, not fixed white — ivory text on white was
            unreadable on Summit Hall. */}
        <div className="mt-4 space-y-6 rounded-2xl border p-5" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
          <label id="settings-name" className="block">
            <span className="eyebrow opacity-70">{dict.eventName}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="mt-2 w-full rounded-xl border px-4 py-3 text-xl"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            />
            {/* v2.5 (A11): the limit sits under the field — the server
                used to fail a 121-character name with a generic
                message and no hint where the limit was. */}
            <span className="mt-1 block text-xs opacity-60">{dict.nameLimitHint}</span>
          </label>

          <label id="settings-date" className="block">
            <span className="eyebrow opacity-70">{dict.eventDate}</span>
            <input
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-2 w-full rounded-xl border px-4 py-3"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            />
            {/* v2.5 (A10): a changed time is not a silent edit — the
                host sees, before saving, that guests are not told
                automatically. */}
            {date && originalDate && date !== originalDate && (
              <span className="mt-1 block text-xs opacity-80">{dict.timeChangeNotice}</span>
            )}
          </label>

          <div id="settings-meals" className="block">
            <span className="eyebrow opacity-70">{dict.mealOptions}</span>
            <div className="mt-2 space-y-2">
              {meals.map((meal, i) => (
                // v1.5 (P2-3): each meal box now carries a VISIBLE label
                // saying which language it is — a placeholder alone
                // disappears the moment the host starts typing.
                // v2.28: the two name boxes stack below the sm
                // breakpoint — side by side at 390 each box is
                // ~140px and "Vegetarian dish" truncates; stacked,
                // each box is full width and the whole name stays
                // visible.
                <div key={i} className="flex flex-col flex-wrap gap-2 sm:flex-row sm:items-end">
                  {/* Details Wave 1 (audit H10): the pair is named —
                      "Meal 1" / "الوجبة 1" — never two identical
                      unlabelled English/Arabic repeats. */}
                  <span className="w-full text-sm font-bold">
                    {dict.mealNumber.replace("{n}", String(i + 1))}
                  </span>
                  <label className="min-w-0 flex-1">
                    <span className="mb-1 block text-xs opacity-70">{dict.mealNameEn}</span>
                    <input
                      value={meal.en}
                      onChange={(e) =>
                        setMeals(meals.map((m, j) => (j === i ? { ...m, en: e.target.value } : m)))
                      }
                      placeholder={dict.mealNameEn}
                      aria-label={`${dict.mealNumber.replace("{n}", String(i + 1))} — ${dict.mealNameEn}`}
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                    />
                  </label>
                  <label className="min-w-0 flex-1">
                    <span className="mb-1 block text-xs opacity-70">{dict.mealNameAr}</span>
                    <input
                      value={meal.ar}
                      onChange={(e) =>
                        setMeals(meals.map((m, j) => (j === i ? { ...m, ar: e.target.value } : m)))
                      }
                      placeholder={dict.mealNameAr}
                      aria-label={`${dict.mealNumber.replace("{n}", String(i + 1))} — ${dict.mealNameAr}`}
                      dir="rtl"
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                    />
                  </label>
                  {/* v2.5 (A9): deleting a meal guests already chose
                      asks first — the first tap shows how many SEATS
                      chose it; the second tap removes it, and the
                      save carries the host's confirmation. */}
                  {mealDeleteArmed === i ? (
                    <span className="flex shrink-0 flex-col items-end gap-1 self-end">
                      <span className="max-w-40 text-end text-xs font-semibold">
                        {dict.mealDeleteWarning
                          .replace("{seats}", String(mealCounts[meal.en] ?? 0))
                          .replace("{seatWord}", seatingNow ? seatNoun(mealCounts[meal.en] ?? 0, lang) : guestNoun(mealCounts[meal.en] ?? 0, lang))}
                      </span>
                      <span className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRemovedMealNames((prev) => [...prev, meal.en]);
                            setMeals(meals.filter((_, j) => j !== i));
                            setMealDeleteArmed(null);
                          }}
                          className="rounded-full border px-3 py-1.5 text-xs font-bold"
                          style={{ borderColor: "#B3261E88", color: "#B3261E" }}
                        >
                          {dict.mealDeleteConfirm}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMealDeleteArmed(null)}
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: `${theme.gold}88` }}
                        >
                          {dict.cancel}
                        </button>
                      </span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        (mealCounts[meal.en] ?? 0) > 0
                          ? setMealDeleteArmed(i)
                          : setMeals(meals.filter((_, j) => j !== i))
                      }
                      className="shrink-0 self-end rounded-full border px-3 py-2 text-xs font-semibold"
                      style={{ borderColor: `${theme.gold}88` }}
                      aria-label={dict.remove}
                    >
                      {dict.remove}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setMeals([...meals, { en: "", ar: "" }])}
              disabled={meals.length >= 6}
              className="mt-2 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
              style={{ borderColor: `${theme.gold}88` }}
            >
              + {dict.addMeal}
            </button>
            {meals.length >= 6 && (
              <p className="mt-2 text-xs opacity-60">{dict.mealMax}</p>
            )}
            {/* Phase 3 (M5): zero meals is allowed — the editor says
                so instead of demanding one (the old min(1) rule). */}
            {meals.length === 0 && (
              <p className="mt-2 text-xs opacity-60">{dict.mealNoneHint}</p>
            )}
          </div>

          <label id="settings-invite" className="block">
            <span className="eyebrow opacity-70">{dict.inviteText}</span>
            <input
              value={inviteText}
              onChange={(e) => setInviteText(e.target.value)}
              placeholder={dict.inviteTextPlaceholder}
              maxLength={200}
              className="mt-2 w-full rounded-xl border px-4 py-3 text-sm"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            />
            <span className="mt-1 block text-xs opacity-60">{dict.inviteTextHint}</span>
          </label>

          <div id="settings-questions" className="block">
            <span className="eyebrow opacity-70">{dict.customQuestions}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.customQuestionsHint}</span>
            <div className="mt-2 space-y-2">
              {questions.map((q, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={q}
                    onChange={(e) =>
                      setQuestions(questions.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    placeholder={dict.questionPlaceholder}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                    style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                  />
                  <button
                    type="button"
                    onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
                    className="shrink-0 rounded-full border px-3 py-2 text-xs font-semibold"
                    style={{ borderColor: `${theme.gold}88` }}
                    aria-label={dict.remove}
                  >
                    {dict.remove}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setQuestions([...questions, ""])}
              disabled={questions.length >= 4}
              className="mt-2 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
              style={{ borderColor: `${theme.gold}88` }}
            >
              + {dict.addQuestion}
            </button>
            {questions.length >= 4 && (
              <p className="mt-2 text-xs opacity-60">{dict.questionMax}</p>
            )}
          </div>

          <div id="settings-theme" className="block">
            <span className="eyebrow opacity-70">{dict.eventTheme}</span>
            <span className="mt-1 block text-xs opacity-60">{dict.themeHint}</span>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <ThemeLookCard
                label={`${dict.themeVenueDefault}${venue ? ` (${venueName(venue, lang)})` : ""}`}
                theme={previewTheme(venue?.theme ?? venues[0].theme)}
                tables={tables}
                selected={themeKey === "venue"}
                onSelect={() => setThemeKey("venue")}
              />
              {/* v2.23 (F22): retired venues' themes are not offered
                  as a look — a host must not pick a cinema/theatre
                  look. The event's own current theme stays visible
                  (themeKey === v.id) so a legacy event's active theme
                  is never hidden from its host. */}
              {venues
                .filter((v) => !RETIRED_VENUE_IDS.includes(v.id) || themeKey === v.id)
                .map((v) => (
                  <ThemeLookCard
                    key={v.id}
                    label={venueName(v, lang)}
                    theme={previewTheme(v.theme)}
                    tables={tables}
                    selected={themeKey === v.id}
                    onSelect={() => setThemeKey(v.id)}
                  />
                ))}
            </div>
          </div>
        </div>
    </>
  );
}
