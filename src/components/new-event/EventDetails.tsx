"use client";

/**
 * Event details (Wave 6 P2 split of NewEventForm.tsx) — name, date,
 * meal options, link mode + control dial, invite text, the
 * save-to-account checkbox, and the Create button. Moved verbatim;
 * no copy, class, endpoint, or behaviour change.
 */
import { useState } from "react";
import { ErrorNotice, PendingSpinner } from "@/components/ui";
import { translateKnownMessage } from "@/lib/i18n-client";
import { DEFAULT_EVENT_THEME } from "@/lib/types";
import type { NewEventFormState } from "./useNewEventForm";
import WeddingExtras from "./WeddingExtras";
import WeddingDesignPicker from "@/components/design/WeddingDesignPicker";
import { sampleForKey, sampleHref, type SampleKey } from "@/lib/shared/template-sample";
import Link from "next/link";
import { signInHref } from "@/lib/shared/self-serve-journey";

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
    doorMode,
    setDoorMode,
    inviteText,
    setInviteText,
    error,
    setError,
    step,
    specError,
    signedIn,
    saveToAccount,
    setSaveToAccount,
    saving,
    create,
    selected,
    previewTheme,
    roundDefault,
    dark,
    // Phase 3 (M2): a no-hall event themes from the product default,
    // never from the (unpicked) default venue.
    noHall,
    eventType,
    templateId,
    designId,
    designSuggestedId,
    setDesignId,
  } = form;
  // v2.23 tokens: the panels + borders take the selected venue's
  // preview theme — never the hardcoded #C9A227 (the Metropolitan
  // gold is #D4AF37). The link-mode / dial pills used to FILL with
  // gold when active; gold never fills a button — the active pill
  // now wears .btn-gold (ink + gold border + ivory text), like the
  // Create button below.
  const pageTheme = previewTheme(
    noHall ? DEFAULT_EVENT_THEME : (selected?.theme ?? roundDefault.theme),
  );
  // F-A (v2.24): the white fields keep the page's ink, not the
  // venue's — a Gala surface is dark in light mode, so light venue
  // ink on a white field would vanish. Dark mode inherits (the
  // .bg-white override darkens the field, light ink reads on it).
  const fieldInk = dark ? undefined : "#3B2A1E";
  return (
    <section
      aria-label={dict.eventDetailsTitle}
      className="mt-6 space-y-4 rounded-2xl border p-5"
      // F-A (v2.24): themed surface ⇒ themed ink (see StepLook).
      style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}
    >
      <h2 className="font-serif text-xl font-semibold">{dict.eventDetailsTitle}</h2>
      <label className="block">
        <span className="eyebrow eyebrow-gold">{dict.eventName}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={dict.duplicateNewNamePlaceholder}
          maxLength={120}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-xl"
          style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
        />
        {/* Step 7 (integration round, F P5): the name as the guest
            will see it — live in Great Vibes script under the
            input, the moment the host types it. It renders only
            once there is a name to show; the input's own
            placeholder covers the empty state. */}
        {name.trim() && (
          <span
            aria-live="polite"
            className="font-script mt-2 block break-words text-3xl leading-tight"
            style={{ color: pageTheme.gold }}
          >
            {name.trim()}
          </span>
        )}
        {/* v2.5 (A11): the limit sits under the field — a longer
            name used to fail with a generic message. */}
        <span className="mt-1 block text-xs opacity-60">{dict.nameLimitHint}</span>
      </label>
      <label className="block">
        <span className="eyebrow eyebrow-gold">{dict.eventDate}</span>
        <input
          type="datetime-local"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3"
          style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
        />
      </label>
      {/* Design at creation (market gaps): wedding/occasion hosts
          choose the invitation design where the event is born —
          three catalogue looks, choice diet, each card a live
          preview wearing the typed name (the sample name before
          typing). The occasion suggestion is pre-selected; a hand
          tap is never overridden by a type switch. Non-occasion
          types never see this — no design is forced on a dinner.
          The live sample opens in a new tab so the half-filled
          form is never lost. */}
      {designId && (
        <div data-design-at-creation={eventType}>
          <span className="eyebrow eyebrow-gold">{dict.designCatalogueTitle}</span>
          <p className="mb-3 mt-1 text-xs opacity-70">{dict.designCatalogueWhat}</p>
          <WeddingDesignPicker
            value={designId}
            onChange={setDesignId}
            suggestedId={designSuggestedId}
            sampleName={
              name.trim() ||
              dict[sampleForKey(eventType)?.nameKey ?? "sampleNameWedding"]
            }
          />
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs opacity-80">
            <span>{dict.designAtCreationNote}</span>
            {/* designId set implies an occasion type, which is a sample key */}
            <Link
              href={sampleHref(eventType as SampleKey)}
              target="_blank"
              rel="noreferrer"
              className="font-semibold underline"
            >
              {dict.designSeeSample}
            </Link>
          </p>
        </div>
      )}
      {/* Meal options — English name + Arabic name each. The guest
          picks one at confirmation; the Arabic invitation shows the
          Arabic name (v1.2 — P1-3). */}
      <div className="block">
        <span className="eyebrow eyebrow-gold">{dict.mealOptions}</span>
        <div className="mt-2 space-y-2">
          {meals.map((meal, i) => (
            // v1.5 (P2-3): each meal box now carries a VISIBLE label
            // saying which language it is — a placeholder alone
            // disappears the moment the host starts typing.
            // v2.28: the two name boxes stack below the sm
            // breakpoint — side by side at 390 each box is ~140px
            // and "Vegetarian dish" truncates; stacked, each box
            // is full width and the whole name stays visible.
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
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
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
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
                />
              </label>
              <button
                type="button"
                onClick={() => setMeals(meals.filter((_, j) => j !== i))}
                disabled={meals.length === 0}
                className="shrink-0 self-end rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                style={{ borderColor: `${pageTheme.gold}88` }}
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
          style={{ borderColor: `${pageTheme.gold}88` }}
        >
          + {dict.addMeal}
        </button>
        {meals.length >= 6 && (
          <p className="mt-2 text-xs opacity-60">{dict.mealMax}</p>
        )}
        {/* Phase 3 (M2): zero meals is a valid choice now — the line
            says what it means (guests just confirm attendance)
            instead of the old "at least one meal is required". */}
        {meals.length === 0 && (
          <p className="mt-2 text-xs opacity-60">{dict.mealNoneHint}</p>
        )}
      </div>
      {/* v2.6 (P0-5 + P2-1): how guests get in — the picker
          pre-filled this from the hall type; the host can change it
          here, with the consequences stated, not discovered later. */}
      <div className="block">
        <span className="eyebrow eyebrow-gold">{dict.linkModeTitle}</span>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setLinkMode("private")}
            className={`rounded-full px-4 py-2 text-sm font-semibold${linkMode === "private" ? " btn-gold" : ""}`}
            style={linkMode === "private" ? undefined : { border: `1px solid ${pageTheme.gold}88` }}
          >
            {dict.privatePerGuest}
          </button>
          <button
            type="button"
            onClick={() => setLinkMode("general")}
            className={`rounded-full px-4 py-2 text-sm font-semibold${linkMode === "general" ? " btn-gold" : ""}`}
            style={linkMode === "general" ? undefined : { border: `1px solid ${pageTheme.gold}88` }}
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
        {/* v2.8 Wave 2 — control dial at creation (§c.1), next to the
            link-mode choice, with the per-mode guidance. */}
        <div className="mt-4">
          <span className="eyebrow eyebrow-gold">{dict.dialTitle}</span>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPickMode("instant")}
              className={`rounded-full px-4 py-2 text-sm font-semibold${pickMode === "instant" ? " btn-gold" : ""}`}
              style={pickMode === "instant" ? undefined : { border: `1px solid ${pageTheme.gold}88` }}
            >
              {dict.dialInstant}
            </button>
            <button
              type="button"
              onClick={() => setPickMode("approval")}
              className={`rounded-full px-4 py-2 text-sm font-semibold${pickMode === "approval" ? " btn-gold" : ""}`}
              style={pickMode === "approval" ? undefined : { border: `1px solid ${pageTheme.gold}88` }}
            >
              {dict.dialApproval}
            </button>
          </div>
          <p className="mt-2 text-xs opacity-70">
            {pickMode === "instant" ? dict.dialInstantHelp : dict.dialApprovalHelp}
          </p>
        </div>
        {/* Full-team round, Phase 2, door mode — design §1: "At the
            door", next to the pick-mode dial. Same two-radio pattern.
            QR-required is the default (today's behaviour); name-list
            is the explicit opt-in, and the risk sentence rides ON the
            option itself — the host opts into the weaker mode with
            the trade-off in front of them. */}
        <div className="mt-4">
          <span className="eyebrow eyebrow-gold">{dict.doorModeTitle}</span>
          <p className="mt-1 text-xs opacity-70">{dict.doorModeHelp}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDoorMode("qr")}
              className={`rounded-full px-4 py-2 text-sm font-semibold${doorMode === "qr" ? " btn-gold" : ""}`}
              style={doorMode === "qr" ? undefined : { border: `1px solid ${pageTheme.gold}88` }}
            >
              {dict.doorModeQr}
            </button>
            <button
              type="button"
              onClick={() => setDoorMode("name-list")}
              className={`rounded-full px-4 py-2 text-sm font-semibold${doorMode === "name-list" ? " btn-gold" : ""}`}
              style={doorMode === "name-list" ? undefined : { border: `1px solid ${pageTheme.gold}88` }}
            >
              {dict.doorModeNameList}
            </button>
          </div>
          <p className="mt-2 text-xs opacity-70">
            {doorMode === "qr" ? dict.doorModeQrHelp : dict.doorModeNameListHelp}
          </p>
        </div>
      </div>
      {/* Wave 3 Slice 2 (W3-02): wedding-only extras — approval
          offered, name-list explained, family wording, and honest
          coming-soon photos/music. Nothing forced, no dead button. */}
      {eventType === "wedding" && (
        <WeddingExtras
          dict={dict}
          gold={pageTheme.gold}
          onUseFamilyWording={() => setInviteText(dict.weddingFamilyWording)}
        />
      )}
      <label id="new-invite" className="block">
        <span className="eyebrow eyebrow-gold">{dict.inviteText}</span>
        <input
          value={inviteText}
          onChange={(e) => setInviteText(e.target.value)}
          placeholder={dict.inviteTextPlaceholder}
          maxLength={200}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
          style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
        />
        <span className="mt-1 block text-xs opacity-60">{dict.inviteTextHint}</span>
      </label>
      {/* v2.28: this notice renders here ONLY when no step above
          renders it — StepDescribe always shows the error, and
          StepReview shows it for a failed draw (specError). Before,
          a failed draw on those steps showed the same notice twice
          on one page (here + in the step). A create-time error on
          the review step (specError false — e.g. a meal-name check)
          still renders here, because the step would not show it. */}
      {error && !(step === "describe" || (step === "review" && specError)) && (
        <>
          {/* v2.24 (F34): translated at render (see StepReview) — a
              stored English notice re-translates on language switch. */}
          <ErrorNotice
            title={translateKnownMessage(error.title, dict)}
            reason={error.reason ? translateKnownMessage(error.reason, dict) : undefined}
            action={error.action ? translateKnownMessage(error.action, dict) : undefined}
            onDismiss={() => setError(null)}
          />
          {/* Market journey: the two self-serve walls carry their
              recovery verb — register (intent preserved) or open
              the existing draft from home. Never a dead end. */}
          {(error.code === "ACCOUNT_REQUIRED" || error.code === "DRAFT_LIMIT") && (
            <Link
              href={
                error.code === "ACCOUNT_REQUIRED"
                  ? signInHref(
                      templateId
                        ? `/events/new?template=${encodeURIComponent(templateId)}`
                        : "/events/new",
                    )
                  : "/home"
              }
              className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
            >
              {error.code === "ACCOUNT_REQUIRED"
                ? dict.accountCreate
                : dict.homeTitle}
            </Link>
          )}
        </>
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
        aria-busy={saving}
        className={`btn-gold mt-4 w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide ${saving ? "btn-shimmer" : "disabled:opacity-50"}`}
      >
        {saving ? (
          <span className="inline-flex items-center justify-center gap-2">
            <PendingSpinner />
            {dict.createEventSaving}
          </span>
        ) : (
          dict.createEvent
        )}
      </button>
      {(!name.trim() || !date) && (
        <p className="mt-2 text-center text-xs opacity-60">
          {dict.createNeedsDetails}
        </p>
      )}
    </section>
  );
}
