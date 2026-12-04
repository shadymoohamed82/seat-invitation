"use client";

/**
 * Step 2a (custom only) — "Describe your place" (Wave 6 P2 split of
 * NewEventForm.tsx): photo first, then free text, plus the vision
 * read beside the description, never instead of it. Moved verbatim;
 * no copy, class, endpoint, or behaviour change.
 */
import Image from "next/image";
import { ErrorNotice } from "@/components/ui";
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
    error,
    setError,
    onDrawMyHall,
  } = form;
  return (
    <section className="mt-8 space-y-4 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
      <p>
        <button type="button" onClick={backToShape} className="text-sm underline">
          ← {dict.backToShape}
        </button>
      </p>
      <label className="block">
        <span className="eyebrow opacity-70">{dict.customVenueName}</span>
        <input
          value={customVenueName}
          onChange={(e) => setCustomVenueName(e.target.value)}
          placeholder={dict.customVenueNamePlaceholder}
          maxLength={120}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-xl"
          style={{ borderColor: "#C9A22766" }}
        />
      </label>
      <div className="block">
        <span className="eyebrow opacity-70">{dict.thePlace}</span>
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
              className="h-24 w-36 rounded-xl object-cover"
            />
            <button
              type="button"
              onClick={() => setCustomPhoto(null)}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: "#C9A22788" }}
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
            style={{ borderColor: "#C9A22788" }}
          >
            {uploading ? dict.loading : dict.addVenuePhoto}
          </button>
        )}
        <input
          ref={customFileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => onCustomPhoto(e.target.files?.[0])}
        />
      </div>
      <label className="block">
        <span className="eyebrow opacity-70">{dict.customVenueDescLabel}</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={dict.customVenueDescPlaceholder}
          maxLength={500}
          rows={3}
          className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
          style={{ borderColor: "#C9A22766" }}
        />
      </label>
      {/* v2.6 (P0-6): vision — beside the description, never
          instead of it. One photo, read server-side; no key means
          an honest 503 and the description flow stays open. */}
      <div className="rounded-2xl border p-4" style={{ borderColor: "#C9A22744" }}>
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
        {!customPhoto && (
          <p className="mt-2 text-center text-xs opacity-60">{dict.addVenuePhoto}</p>
        )}
        {visionError && (
          <p className="mt-2 text-sm font-semibold text-red-800">{visionError}</p>
        )}
      </div>
      {error && (
        <ErrorNotice
          title={error.title}
          reason={error.reason}
          action={error.action}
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
