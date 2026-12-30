"use client";

/**
 * Profile event-defaults section — extracted verbatim from
 * ProfileEditor.tsx (check8 slice A, god-component split):
 * default venue, meals, door mode and language on the cream
 * card, visibly separate from branding. The editor owns the
 * draft state and passes it down. No copy/i18n changes.
 */
import type { Dict } from "@/lib/i18n-client";
import type { ProfileDraft } from "@/lib/shared/organizer-profile-draft";
import {
  MAX_MEALS,
  type ProfileVenueOption,
  inputClass,
  type SetProfileDraftField,
} from "./profile-editor-shared";

export default function ProfileDefaultsSection({
  dict,
  lang,
  draft,
  set,
  venues,
  clearMealsDefault,
}: {
  dict: Dict;
  lang: string;
  draft: ProfileDraft;
  set: SetProfileDraftField;
  venues: ProfileVenueOption[];
  clearMealsDefault: () => void;
}) {
  return (
    <>
      {/* Step 7 (F P7): "Your defaults" — hall, meals, door,
          language — on the current cream card. Same fields, same
          order, same validation; only the grouping moved. */}
      <div
        className="chrome-card mt-8 rounded-3xl p-5"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
      >
      {/* Event defaults — visibly separate from branding. */}
      <section aria-label={dict.profileDefaultsTitle}>
        <h2 className="chrome-title text-2xl">{dict.profileDefaultsTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
          {dict.profileDefaultsWhat}
        </p>
        <div className="mt-4 space-y-6">
          <div>
            <label htmlFor="profile-default-venue" className="text-sm font-bold">
              {dict.profileDefaultVenue}
            </label>
            <select
              id="profile-default-venue"
              value={draft.defaultVenueId}
              onChange={(e) => set("defaultVenueId", e.target.value)}
              className={inputClass}
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            >
              <option value="">{dict.profileDefaultVenueNone}</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {lang === "ar" ? v.nameAr : v.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="text-sm font-bold">{dict.profileDefaultMeals}</span>
            <div className="mt-2 space-y-3">
              {draft.meals.map((meal, i) => (
                <div key={i} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`profile-meal-en-${i}`} className="sr-only">
                      {dict.profileDefaultMealEn}
                    </label>
                    <input
                      id={`profile-meal-en-${i}`}
                      type="text"
                      value={meal.en}
                      placeholder={dict.profileDefaultMealEn}
                      onChange={(e) =>
                        set(
                          "meals",
                          draft.meals.map((m, j) =>
                            j === i ? { ...m, en: e.target.value } : m,
                          ),
                        )
                      }
                      maxLength={40}
                      autoComplete="off"
                      className="block w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`profile-meal-ar-${i}`} className="sr-only">
                      {dict.profileDefaultMealAr}
                    </label>
                    <input
                      id={`profile-meal-ar-${i}`}
                      type="text"
                      value={meal.ar}
                      placeholder={dict.profileDefaultMealAr}
                      onChange={(e) =>
                        set(
                          "meals",
                          draft.meals.map((m, j) =>
                            j === i ? { ...m, ar: e.target.value } : m,
                          ),
                        )
                      }
                      maxLength={40}
                      autoComplete="off"
                      dir="rtl"
                      lang="ar"
                      className="block w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`${dict.remove} ${i + 1}`}
                    // Step 2 (D2): the last row CAN be removed —
                    // zero rows is how the host says "no meals, on
                    // purpose" (an explicit empty default). The old
                    // `length <= 1` guard made that state
                    // unreachable from the editor.
                    onClick={() =>
                      set(
                        "meals",
                        draft.meals.filter((_, j) => j !== i),
                      )
                    }
                    className="pill-action shrink-0 rounded-full border px-3 py-2 text-sm font-semibold disabled:opacity-40"
                    style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                  >
                    {dict.remove}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              disabled={draft.meals.length >= MAX_MEALS}
              onClick={() => set("meals", [...draft.meals, { en: "", ar: "" }])}
              className="pill-action mt-3 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-40"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            >
              {dict.profileDefaultMealsAdd}
            </button>
            {draft.meals.length >= MAX_MEALS && (
              <p className="mt-1 text-sm chrome-ink-2">{dict.profileDefaultMealsMax}</p>
            )}
            {/* D2 gap fix (market readiness): the "no default"
                control — the set → unset affordance the venue
                (None option) and door/language (None radios)
                already have. When a default exists, the button
                clears it back to no-default; when none exists, the
                line says so, so the host can tell the two empty
                states apart. */}
            {draft.mealsDefault ? (
              <button
                type="button"
                onClick={clearMealsDefault}
                className="pill-action mt-3 ms-2 inline-block rounded-full border px-4 py-2 text-sm font-semibold"
                style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              >
                {dict.profileDefaultMealsClear}
              </button>
            ) : (
              <p className="mt-2 text-sm chrome-ink-2">{dict.profileDefaultMealsNoneHint}</p>
            )}
          </div>

          <fieldset>
            <legend className="text-sm font-bold">{dict.profileDefaultDoor}</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              {(
                [
                  ["", dict.profileDefaultDoorNone],
                  ["qr", dict.profileDoorQr],
                  ["name-list", dict.profileDoorNameList],
                ] as const
              ).map(([value, label]) => (
                <label key={value || "none"} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="profile-default-door"
                    value={value}
                    checked={draft.defaultDoorMode === value}
                    onChange={() => set("defaultDoorMode", value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-bold">{dict.profileDefaultLanguage}</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              {(
                [
                  ["", dict.profileDefaultLanguageNone],
                  ["en", dict.profileLangEn],
                  ["ar", dict.profileLangAr],
                ] as const
              ).map(([value, label]) => (
                <label key={value || "none"} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="profile-default-language"
                    value={value}
                    checked={draft.defaultLanguage === value}
                    onChange={() => set("defaultLanguage", value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>
      </div>
    </>
  );
}
