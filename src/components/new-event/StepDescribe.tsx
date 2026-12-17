"use client";

/**
 * Step 2a (custom only) — "Describe your place" (Wave 6 P2 split of
 * NewEventForm.tsx): photo first, then free text, plus the vision
 * read beside the description, never instead of it. Moved verbatim;
 * no copy, class, endpoint, or behaviour change.
 */
import Image from "next/image";
import { ErrorNotice } from "@/components/ui";
import { NightProgress } from "@/components/shared/loading";
import { translateKnownMessage } from "@/lib/i18n-client";
import { isDataPhoto } from "@/lib/photo-storage";
import type { NewEventFormState } from "./useNewEventForm";

export default function StepDescribe({ form }: { form: NewEventFormState }) {
  const {
    dict,
    backToShape,
    customVenueName,
    setCustomVenueName,
    customPhoto,
    setCustomPhoto,
    customFileRef,
    onCustomPhoto,
    uploading,
    description,
    setDescription,
    onReadPhoto,
    visionBusy,
    visionError,
    vision,
    setStep,
    customLayout,
    customSeats,
    error,
    setError,
    onDrawMyHall,
    previewTheme,
    customTheme,
    dark,
  } = form;
  // v2.23 tokens: the custom hall's preview theme, never #C9A227.
  const pageTheme = previewTheme(customTheme);
  // L-07: the result line for the third vision phase — the counts
  // come from the layout the server just returned (customLayout),
  // never guessed: long tables when the photo had any, else the
  // total table count.
  const visionLongTables = customLayout?.filter((t) => t.kind === "long").length ?? 0;
  const visionResult =
    visionLongTables > 0
      ? dict.visionResultLong
          .replace("{longTables}", String(visionLongTables))
          .replace("{seats}", String(customSeats))
      : dict.visionResultTables
          .replace("{tables}", String(customLayout?.length ?? 0))
          .replace("{seats}", String(customSeats));
  // F-A (v2.24): the white fields keep the page's ink, not the
  // venue's — a Gala surface is dark in light mode, so light venue
  // ink on a white field would vanish. Dark mode inherits (the
  // .bg-white override darkens the field, light ink reads on it).
  const fieldInk = dark ? undefined : "#3B2A1E";
  return (
    <section aria-label={dict.customVenueTitle} className="mt-8 space-y-4 rounded-2xl border p-5" style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}>
      <p>
        <button type="button" onClick={backToShape} className="text-sm underline">
          <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {dict.backToShape}
        </button>
      </p>
      <label className="block">
        <span className="eyebrow eyebrow-gold">{dict.customVenueName}</span>
        <input
          value={customVenueName}
          onChange={(e) => setCustomVenueName(e.target.value)}
          placeholder={dict.customVenueNamePlaceholder}
          maxLength={120}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-xl"
          style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
        />
      </label>
      <div className="block">
        <span className="eyebrow eyebrow-gold">{dict.thePlace}</span>
        <p className="mt-1 text-sm opacity-70">{dict.customVenuePhotoLabel}</p>
        {customPhoto ? (
          <div className="mt-3 flex items-center gap-3">
            <Image
              src={customPhoto}
              alt={customVenueName || dict.customVenueCard}
              width={192}
              height={128}
              loading="lazy"
              unoptimized={isDataPhoto(customPhoto)}
              className="h-24 w-36 rounded-xl object-cover transition-opacity duration-300 ease-product"
              // L-07: while vision reads the photo it sits dimmed
              // inside a gold frame — the host sees WHAT is being
              // read. Opacity only; the frame appears with the read.
              style={
                visionBusy
                  ? { opacity: 0.5, boxShadow: `0 0 0 2px ${pageTheme.gold}` }
                  : undefined
              }
            />
            <button
              type="button"
              onClick={() => setCustomPhoto(null)}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: `${pageTheme.gold}88` }}
            >
              {dict.remove}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => customFileRef.current?.click()}
            disabled={uploading}
            className="mt-3 rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
            style={{ borderColor: `${pageTheme.gold}88` }}
          >
            {uploading ? dict.pendingUploadingPhoto : dict.addVenuePhoto}
          </button>
        )}
        <input
          ref={customFileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          className="hidden"
          onChange={(e) => onCustomPhoto(e.target.files?.[0])}
        />
      </div>
      <label className="block">
        <span className="eyebrow eyebrow-gold">{dict.customVenueDescLabel}</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={dict.customVenueDescPlaceholder}
          maxLength={500}
          rows={3}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
          style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
        />
      </label>
      {/* v2.6 (P0-6): vision — beside the description, never
          instead of it. One photo, read server-side; no key means
          an honest 503 and the description flow stays open. */}
      <div className="rounded-2xl border p-4" style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}>
        <p className="text-sm font-bold">{dict.visionTitle}</p>
        <p className="mt-1 text-sm opacity-70">{dict.visionHint}</p>
        <button
          type="button"
          onClick={onReadPhoto}
          disabled={!customPhoto || visionBusy}
          className="btn-gold mt-3 w-full rounded-full px-5 py-3 text-sm font-bold disabled:opacity-50"
        >
          {visionBusy ? dict.visionReading : dict.visionReadPhoto}
        </button>
        {/* L-07: staged, honest progress — three phases with real
            states, no fake percentages. Phase 1 is done the moment
            the upload lands (customPhoto set); phase 2 is active
            only while the vision call is in flight, with an
            indeterminate spinner beside the phase line; phase 3
            appears only when the server has answered, with the
            counts from the returned layout and a button to the
            review step. The panel is inline — the description
            above stays editable while vision runs, and a failure
            shows the existing visionError below with the Read
            button as the retry. */}
        {customPhoto && !visionError && (
          <NightProgress
            className="mt-3"
            steps={[
              { label: dict.visionPhotoReceived, state: "done" },
              {
                label: dict.visionReadingTables,
                state: vision ? "done" : visionBusy ? "current" : "todo",
              },
              {
                label: dict.settingYourTables,
                state: vision && customLayout ? "current" : "todo",
              },
            ]}
          />
        )}
        {customPhoto && (
          <ol className="mt-3 space-y-1.5 text-sm" aria-live="polite">
            <li className="flex items-center gap-2">
              <span aria-hidden className="font-bold" style={{ color: pageTheme.gold }}>
                ✓
              </span>
              <span>{dict.visionPhotoReceived}</span>
            </li>
            {/* Fix round (verifier cosmetic note): the phase-2 line is
                a PROGRESS indicator — once the call has settled with
                an error (no-key 503 or the 30 s timeout — both set
                visionError), it must clear, not sit beside the error
                box reading "○ Reading the tables…" as if it were
                still working. The error box below is the settled
                state, with the Read button as the retry. While the
                call is in flight (visionBusy) or before it starts,
                the line shows exactly as before. */}
            {!visionError && (
              <li className="flex items-center gap-2">
                {visionBusy ? (
                  <span aria-hidden className="night-segment-current inline-block h-2.5 w-2.5 shrink-0 rounded-full" />
                ) : vision ? (
                  <span aria-hidden className="font-bold" style={{ color: pageTheme.gold }}>
                    ✓
                  </span>
                ) : (
                  <span aria-hidden className="opacity-40">
                    ○
                  </span>
                )}
                <span className={vision || visionBusy ? "" : "opacity-60"}>
                  {dict.visionReadingTables}
                </span>
              </li>
            )}
            {vision && customLayout && (
              <li className="flex flex-wrap items-center gap-2">
                <span aria-hidden className="font-bold" style={{ color: pageTheme.gold }}>
                  ✓
                </span>
                <span className="font-semibold">{visionResult}</span>
                <button
                  type="button"
                  onClick={() => setStep("review")}
                  className="rounded-full border px-3 py-1 text-xs font-semibold"
                  style={{ borderColor: `${pageTheme.gold}88` }}
                >
                  {dict.checkMapTitle}
                </button>
              </li>
            )}
          </ol>
        )}
        {!customPhoto && (
          <p className="mt-2 text-center text-xs opacity-60">{dict.addVenuePhoto}</p>
        )}
        {visionError && (
          // F-A (v2.24): the error sits on the themed surface, not
          // on its own light chip — dark red on a dark Gala surface
          // is unreadable in light mode. The light chip is the
          // claim warning's pattern (CreatedPanel): the same
          // --danger / --danger-bg token pair, readable in both modes
          // without a light card in dark.
          <p className="mt-2 rounded-xl border p-3 text-sm font-semibold" style={{ borderColor: "var(--chrome-danger-hairline)", background: "var(--danger-bg)", color: "var(--danger)" }}>{visionError}</p>
        )}
      </div>
      {error && (
        // v2.24 (F34): translated at render (see StepReview) — a
        // stored English notice re-translates on language switch.
        <ErrorNotice
          title={translateKnownMessage(error.title, dict)}
          reason={error.reason ? translateKnownMessage(error.reason, dict) : undefined}
          action={error.action ? translateKnownMessage(error.action, dict) : undefined}
          onDismiss={() => setError(null)}
        />
      )}
      <button
        type="button"
        onClick={onDrawMyHall}
        disabled={!description.trim()}
        className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
      >
        {dict.drawMyHall}
      </button>
      {!description.trim() && (
        <p className="mt-2 text-center text-xs opacity-60">{dict.customVenueDescLabel}</p>
      )}
    </section>
  );
}
