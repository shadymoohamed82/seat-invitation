"use client";

/**
 * Event details (Wave 6 P2 split of NewEventForm.tsx) — name, date,
 * meal options, link mode + control dial, invite text, the
 * save-to-account checkbox, and the Create button. Moved verbatim;
 * no copy, class, endpoint, or behaviour change.
 */
import { ErrorNotice } from "@/components/ui";
import type { NewEventFormState } from "./useNewEventForm";

export default function EventDetails({ form }: { form: NewEventFormState }) {
  const {
    dict,
    name,
    setName,
    date,
    setDate,
    meals,
    setMeals,
    linkMode,
    setLinkMode,
    pickMode,
    setPickMode,
    inviteText,
    setInviteText,
    error,
    setError,
    signedIn,
    saveToAccount,
    setSaveToAccount,
    saving,
    create,
    selected,
  } = form;
  return (
    <div className="mt-6 space-y-4 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
      <label className="block">
        <span className="eyebrow opacity-70">{dict.eventName}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={dict.duplicateNewNamePlaceholder}
          maxLength={120}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-xl"
          style={{ borderColor: "#C9A22766" }}
        />
        {/* v2.5 (A11): the limit sits under the field — a longer
            name used to fail with a generic message. */}
        <span className="mt-1 block text-xs opacity-60">{dict.nameLimitHint}</span>
      </label>
      <label className="block">
        <span className="eyebrow opacity-70">{dict.eventDate}</span>
        <input
          type="datetime-local"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3"
          style={{ borderColor: "#C9A22766" }}
        />
      </label>
      {/* Meal options — English name + Arabic name each. The guest
          picks one at confirmation; the Arabic invitation shows the
          Arabic name (v1.2 — P1-3). */}
      <div className="block">
        <span className="eyebrow opacity-70">{dict.mealOptions}</span>
        <div className="mt-2 space-y-2">
          {meals.map((meal, i) => (
            // v1.5 (P2-3): each meal box now carries a VISIBLE label
            // saying which language it is — a placeholder alone
            // disappears the moment the host starts typing.
            <div key={i} className="flex items-end gap-2">
              <label className="min-w-0 flex-1">
                <span className="mb-1 block text-xs opacity-70">{dict.mealNameEn}</span>
                <input
                  value={meal.en}
                  onChange={(e) =>
                    setMeals(meals.map((m, j) => (j === i ? { ...m, en: e.target.value } : m)))
                  }
                  placeholder={dict.mealNameEn}
                  aria-label={dict.mealNameEn}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: "#C9A22766" }}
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
                  aria-label={dict.mealNameAr}
                  dir="rtl"
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: "#C9A22766" }}
                />
              </label>
              <button
                type="button"
                onClick={() => setMeals(meals.filter((_, j) => j !== i))}
                disabled={meals.length <= 1}
                className="shrink-0 rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                style={{ borderColor: "#C9A22788" }}
                aria-label={dict.remove}
              >
                {dict.remove}
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setMeals([...meals, { en: "", ar: "" }])}
          disabled={meals.length >= 6}
          className="mt-2 rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
          style={{ borderColor: "#C9A22788" }}
        >
          + {dict.addMeal}
        </button>
        {meals.length >= 6 && (
          <p className="mt-2 text-xs opacity-60">{dict.mealMax}</p>
        )}
        {meals.length <= 1 && (
          <p className="mt-2 text-xs opacity-60">{dict.mealRequired}</p>
        )}
      </div>
      {/* v2.6 (P0-5 + P2-1): how guests get in — the picker
          pre-filled this from the hall type; the host can change it
          here, with the consequences stated, not discovered later. */}
      <div className="block">
        <span className="eyebrow opacity-70">{dict.linkModeTitle}</span>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setLinkMode("private")}
            className="rounded-full px-4 py-2 text-sm font-semibold"
            style={{
              background: linkMode === "private" ? "#C9A227" : "transparent",
              color: linkMode === "private" ? "#2A1D13" : undefined,
              border: "1px solid #C9A22788",
            }}
          >
            {dict.privatePerGuest}
          </button>
          <button
            type="button"
            onClick={() => setLinkMode("general")}
            className="rounded-full px-4 py-2 text-sm font-semibold"
            style={{
              background: linkMode === "general" ? "#C9A227" : "transparent",
              color: linkMode === "general" ? "#2A1D13" : undefined,
              border: "1px solid #C9A22788",
            }}
          >
            {dict.generalLink}
          </button>
        </div>
        <p className="mt-2 text-xs opacity-70">
          {linkMode === "private" ? dict.linkPrivateGuide : dict.linkGeneralGuide}
        </p>
        {selected?.hallType === "banquet" && (
          <p className="mt-2 text-xs opacity-70">{dict.hostAssignedNote}</p>
        )}
        {selected?.hallType === "theatre" && (
          <p className="mt-2 text-xs opacity-70">{dict.theatreLinkNote}</p>
        )}
        {/* v2.8 Wave 2 — control dial at creation (§c.1), next to the
            link-mode choice, with the per-mode guidance. */}
        <div className="mt-4">
          <span className="eyebrow opacity-70">{dict.dialTitle}</span>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPickMode("instant")}
              className="rounded-full px-4 py-2 text-sm font-semibold"
              style={{
                background: pickMode === "instant" ? "#C9A227" : "transparent",
                color: pickMode === "instant" ? "#2A1D13" : undefined,
                border: "1px solid #C9A22788",
              }}
            >
              {dict.dialInstant}
            </button>
            <button
              type="button"
              onClick={() => setPickMode("approval")}
              className="rounded-full px-4 py-2 text-sm font-semibold"
              style={{
                background: pickMode === "approval" ? "#C9A227" : "transparent",
                color: pickMode === "approval" ? "#2A1D13" : undefined,
                border: "1px solid #C9A22788",
              }}
            >
              {dict.dialApproval}
            </button>
          </div>
          <p className="mt-2 text-xs opacity-70">
            {pickMode === "instant" ? dict.dialInstantHelp : dict.dialApprovalHelp}
          </p>
        </div>
      </div>
      <label className="block">
        <span className="eyebrow opacity-70">{dict.inviteText}</span>
        <input
          value={inviteText}
          onChange={(e) => setInviteText(e.target.value)}
          placeholder={dict.inviteTextPlaceholder}
          maxLength={200}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
          style={{ borderColor: "#C9A22766" }}
        />
        <span className="mt-1 block text-xs opacity-60">{dict.inviteTextHint}</span>
      </label>
      {error && (
        <ErrorNotice
          title={error.title}
          reason={error.reason}
          action={error.action}
          onDismiss={() => setError(null)}
        />
      )}
      {/* v2.11 (Phase 3): a signed-in host may save the event to
          their account as well as the host link. Anonymous hosts
          never see this — creation stays secret-link-first. */}
      {signedIn && (
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={saveToAccount}
            onChange={(e) => setSaveToAccount(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <span className="font-semibold">{dict.accountSaveToAccount}</span>
            <span className="block text-xs opacity-60">{dict.accountSaveToAccountWhat}</span>
          </span>
        </label>
      )}
      {/* v2.4 (item 3): the created-host-link panel moved to the top
          of the page (early return above) — this is only the Create
          button now. */}
      <button
        type="button"
        onClick={create}
        disabled={saving || !name.trim() || !date}
        className="btn-gold mt-4 w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
      >
        {saving ? dict.loading : dict.createEvent}
      </button>
      {(!name.trim() || !date) && (
        <p className="mt-2 text-center text-xs opacity-60">
          {dict.createNeedsDetails}
        </p>
      )}
    </div>
  );
}
