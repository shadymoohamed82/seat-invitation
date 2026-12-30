"use client";

/**
 * Guest journey — the post-confirm change step (Wave 3 split).
 *
 * The change-confirm / change-meal section that used to be inline in
 * InviteFlow.tsx, moved out word for word: the guest picks new seats
 * on the map (change-map, a HallStep), then lands here to pick a meal
 * and submit one atomic change call — or changes only the meal
 * (change-meal). After the numbers deadline the server refuses with
 * FROZEN and a reason. No behaviour change, no copy change.
 */
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice } from "@/components/ui";
import { mealDisplayName } from "@/lib/i18n-client";
import { eyebrowGold, type Event, type SeatView, type VenueTheme } from "@/lib/types";
import type { MapNotice } from "./HallStep";

export default function ChangeStep({
  step,
  event,
  theme,
  changeSeats,
  changeMeal,
  notice,
  busy,
  seatLabelOf,
  onChangeMeal,
  onSubmit,
  onCancel,
  onDismissNotice,
}: {
  /** "change-confirm" = new seats + meal; "change-meal" = meal only. */
  step: "change-confirm" | "change-meal";
  event: Event;
  theme: VenueTheme;
  changeSeats: SeatView[];
  changeMeal: string | null;
  notice: MapNotice | null;
  busy: boolean;
  seatLabelOf: (seat: SeatView) => string;
  onChangeMeal: (meal: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onDismissNotice: () => void;
}) {
  const { dict, lang } = useLang();
  return (
    <section className="rise mt-4">
      <p className="eyebrow text-center" style={{ color: eyebrowGold(theme) }}>
        {step === "change-meal" ? dict.changeMealTitle : dict.changeTitle}
      </p>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      <div className="mt-6 rounded-2xl border p-6 shadow-md" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
        {step === "change-confirm" && (
          <p className="font-semibold">
            {changeSeats.map((x) => seatLabelOf(x)).join(", ") || dict.changePickNew}
          </p>
        )}
        {event.mealOptions.length > 0 && (<>
        <h3 className="mt-4 font-extrabold tracking-tight text-xl">{dict.chooseYourMeal}</h3>
        <div className="mt-4 grid grid-cols-2 gap-4">
          {event.mealOptions.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChangeMeal(m)}
              aria-pressed={changeMeal === m}
              className="min-h-11 break-words rounded-2xl border-2 p-4 text-center font-semibold transition hover:shadow-md [overflow-wrap:anywhere]"
              style={{
                borderColor: changeMeal === m ? theme.gold : `${theme.gold}44`,
                background: changeMeal === m ? `${theme.gold}22` : "transparent",
              }}
            >
              {changeMeal === m && <span aria-hidden className="me-1 font-bold">✓</span>}
              {mealDisplayName(event.mealOptions, event.mealOptionsAr, m, lang)}
            </button>
          ))}
        </div>
        </>)}
        <button
          type="button"
          onClick={onSubmit}
          disabled={busy || (step === "change-confirm" && changeSeats.length === 0 && !changeMeal) || (step === "change-meal" && !changeMeal)}
          className="btn-gold mt-6 min-h-12 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
        >
          {busy ? dict.pendingSavingChange : dict.changeConfirm}
        </button>
        {step === "change-meal" && !changeMeal && !busy && (
          <p className="mt-2 text-center text-sm opacity-80">{dict.pickMealFirst}</p>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="mt-2 flex min-h-11 w-full items-center justify-center text-sm underline opacity-70"
        >
          {dict.cancel}
        </button>
      </div>
    </section>
  );
}
