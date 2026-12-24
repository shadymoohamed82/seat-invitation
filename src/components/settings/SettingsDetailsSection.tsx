"use client";
/** R2-3: Event details split for §5.3 order — name/date, then
 * (hall in SettingsHallSection), Invitation look, identity,
 * invitation text/meals/questions, then place/map. Chrome cards;
 * only the look miniatures wear event colours. State/save owned
 * by SettingsForm, unchanged. */
import type { Dispatch, SetStateAction } from "react";
import { useLang } from "@/components/LanguageProvider";
import { INVITATION_LOOKS } from "@/lib/shared/hall-identity";
import { DEFAULT_EVENT_THEME, type Venue, type VenueTheme } from "@/lib/types";
import { venueName, seatNoun, guestNoun } from "@/lib/i18n-client";

function InvitationLookCard({label,theme,selected,onSelect,lookId}:{label:string;theme:VenueTheme;selected:boolean;onSelect:()=>void;lookId:string}) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected} data-invitation-look={lookId}
      className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
      style={{borderColor:selected?theme.gold:`${theme.gold}44`,background:theme.surface,color:theme.ink,boxShadow:selected?`0 0 0 2px ${theme.gold}55`:undefined}}>
      {/* Invitation miniature — what the guest's invitation wears,
          not a hall map: the look must not read as another hall. */}
      <div className="px-4 py-5 text-center" style={{background:theme.bg}}>
        <span aria-hidden className="mx-auto block h-px w-10" style={{background:theme.gold}} />
        <span className="font-serif mt-2 block text-lg font-semibold">{label}</span>
        <span aria-hidden className="mt-2 flex justify-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{background:theme.gold}} />
          <span className="h-2 w-2 rounded-full" style={{background:theme.burgundy}} />
          <span className="h-2 w-2 rounded-full border" style={{background:theme.surface,borderColor:`${theme.gold}66`}} />
        </span>
      </div>
    </button>
  );
}

export function SettingsNameDateSection({name,setName,date,setDate,originalDate}:{name:string;setName:Dispatch<SetStateAction<string>>;date:string;setDate:Dispatch<SetStateAction<string>>;originalDate:string}) {
  const {dict}=useLang();
  return <div className="chrome-card mt-4 space-y-6 p-5"><label id="settings-name" className="block scroll-mt-24">
            <span className="eyebrow chrome-ink-2">{dict.eventName}</span>
            <input
              value={name}
              dir="auto"
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              className="mt-2 w-full rounded-xl border px-4 py-3 text-xl"
              style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
            />
            {/* v2.5 (A11): the limit sits under the field — the server
                used to fail a 121-character name with a generic
                message and no hint where the limit was. */}
            <span className="mt-1 block text-xs chrome-ink-3">{dict.nameLimitHint}</span>
          </label>

          <label id="settings-date" className="block scroll-mt-24">
            <span className="eyebrow chrome-ink-2">{dict.eventDate}</span>
            <input
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-2 w-full rounded-xl border px-4 py-3"
              style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
            />
            {/* v2.5 (A10): a changed time is not a silent edit — the
                host sees, before saving, that guests are not told
                automatically. */}
            {date && originalDate && date !== originalDate && (
              <span className="mt-1 block text-xs chrome-ink-2">{dict.timeChangeNotice}</span>
            )}
          </label>

          </div>;
}

export function SettingsInvitationLookSection({venue,previewTheme,themeKey,setThemeKey,customTheme}:{venue:Venue|undefined;previewTheme:(t:VenueTheme)=>VenueTheme;themeKey:string;setThemeKey:Dispatch<SetStateAction<string>>;customTheme:VenueTheme|null}) {
  const {dict,lang}=useLang();
  return (
    <div className="chrome-card mt-4 space-y-6 p-5">
      <div id="settings-theme" className="block scroll-mt-24">
        <h2 className="chrome-title text-xl">{dict.invitationLook}</h2>
        <span className="chrome-ink-2 mt-1 block text-sm">{dict.invitationLookHint}</span>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <InvitationLookCard lookId="venue" label={`${dict.themeVenueDefault}${venue?` (${venueName(venue,lang)})`:""}`}
            theme={previewTheme(venue?.theme ?? DEFAULT_EVENT_THEME)} selected={themeKey==="venue"} onSelect={()=>setThemeKey("venue")} />
          {INVITATION_LOOKS.map((look)=>(
            <InvitationLookCard key={look.id} lookId={look.id} label={lang==="ar"?look.nameAR:look.nameEN}
              theme={previewTheme(look.theme)} selected={themeKey===look.id} onSelect={()=>setThemeKey(look.id)} />
          ))}
          {themeKey==="custom" && customTheme && (
            <InvitationLookCard lookId="custom" label={dict.invitationLookCurrent}
              theme={previewTheme(customTheme)} selected onSelect={()=>setThemeKey("custom")} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Transform4: invite words (Invitation room), meals (Night),
 * questions (Guests) — one home each, split from the old bundle. */
export function SettingsInviteTextSection({inviteText,setInviteText}:{inviteText:string;setInviteText:Dispatch<SetStateAction<string>>}) {
  const {dict}=useLang();
  return <div className="chrome-card mt-4 space-y-6 p-5"><label id="settings-invite" className="block scroll-mt-24">
            <span className="eyebrow chrome-ink-2">{dict.inviteText}</span>
            <input
              id="settings-invite-text"
              value={inviteText}
              onChange={(e) => setInviteText(e.target.value)}
              placeholder={dict.inviteTextPlaceholder}
              maxLength={200}
              className="mt-2 w-full rounded-xl border px-4 py-3 text-sm"
              style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
            />
            <span className="mt-1 block text-xs chrome-ink-3">{dict.inviteTextHint}</span>
          </label>
          </div>;
}

export function SettingsMealsSection({meals,setMeals,mealCounts,mealDeleteArmed,setMealDeleteArmed,setRemovedMealNames,seatingNow}:{meals:{en:string;ar:string}[];setMeals:Dispatch<SetStateAction<{en:string;ar:string}[]>>;mealCounts:Record<string,number>;mealDeleteArmed:number|null;setMealDeleteArmed:Dispatch<SetStateAction<number|null>>;setRemovedMealNames:Dispatch<SetStateAction<string[]>>;seatingNow:boolean}) {
  const {dict,lang}=useLang();
  return <div className="chrome-card mt-4 space-y-6 p-5">
          <div id="settings-meals" className="block scroll-mt-24">
            <span className="eyebrow chrome-ink-2">{dict.mealOptions}</span>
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
                    <span className="mb-1 block text-xs chrome-ink-2">{dict.mealNameEn}</span>
                    <input
                      value={meal.en}
                      onChange={(e) =>
                        setMeals(meals.map((m, j) => (j === i ? { ...m, en: e.target.value } : m)))
                      }
                      placeholder={dict.mealNameEn}
                      aria-label={`${dict.mealNumber.replace("{n}", String(i + 1))} — ${dict.mealNameEn}`}
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
                    />
                  </label>
                  <label className="min-w-0 flex-1">
                    <span className="mb-1 block text-xs chrome-ink-2">{dict.mealNameAr}</span>
                    <input
                      value={meal.ar}
                      onChange={(e) =>
                        setMeals(meals.map((m, j) => (j === i ? { ...m, ar: e.target.value } : m)))
                      }
                      placeholder={dict.mealNameAr}
                      aria-label={`${dict.mealNumber.replace("{n}", String(i + 1))} — ${dict.mealNameAr}`}
                      dir="rtl"
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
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
                          style={{ borderColor: "var(--chrome-danger)", color: "var(--chrome-danger)" }}
                        >
                          {dict.mealDeleteConfirm}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMealDeleteArmed(null)}
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: "var(--chrome-line-strong)" }}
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
                      style={{ borderColor: "var(--chrome-line-strong)" }}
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
              style={{ borderColor: "var(--chrome-line-strong)" }}
            >
              + {dict.addMeal}
            </button>
            {meals.length >= 6 && (
              <p className="mt-2 text-xs chrome-ink-3">{dict.mealMax}</p>
            )}
            {/* Phase 3 (M5): zero meals is allowed — the editor says
                so instead of demanding one (the old min(1) rule). */}
            {meals.length === 0 && (
              <p className="mt-2 text-xs chrome-ink-3">{dict.mealNoneHint}</p>
            )}
          </div>
          </div>;
}

export function SettingsQuestionsSection({questions,setQuestions}:{questions:string[];setQuestions:Dispatch<SetStateAction<string[]>>}) {
  const {dict}=useLang();
  return <div className="chrome-card mt-4 space-y-6 p-5">
          <div id="settings-questions" className="block scroll-mt-24">
            <span className="eyebrow chrome-ink-2">{dict.customQuestions}</span>
            <span className="mt-1 block text-xs chrome-ink-3">{dict.customQuestionsHint}</span>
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
                    style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
                  />
                  <button
                    type="button"
                    onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
                    className="shrink-0 rounded-full border px-3 py-2 text-xs font-semibold"
                    style={{ borderColor: "var(--chrome-line-strong)" }}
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
              style={{ borderColor: "var(--chrome-line-strong)" }}
            >
              + {dict.addQuestion}
            </button>
            {questions.length >= 4 && (
              <p className="mt-2 text-xs chrome-ink-3">{dict.questionMax}</p>
            )}
          </div>

          </div>;
}
