"use client";

/**
 * Optional venue photo (Wave 6 P2 split of NewEventForm.tsx) —
 * organizer-provided only. Built-in flow: uploads to the selected
 * venue. Custom flow: the photo lives in Step 2a instead, so this
 * section hides. Moved verbatim; no copy, class, endpoint, or
 * behaviour change.
 */
import Image from "next/image";
import { isDataPhoto } from "@/lib/photo-storage";
import { venueName } from "@/lib/i18n-client";
import { PHOTO_ACCEPT } from "@/lib/photo";
import type { NewEventFormState } from "./useNewEventForm";

export default function VenuePhotoSection({ form }: { form: NewEventFormState }) {
  const { dict, lang, selected, photo, uploading, fileRef, onPhoto, removePhoto, previewTheme, roundDefault } = form;
  // v2.23 tokens: the selected venue's preview theme, never #C9A227.
  const pageTheme = previewTheme(selected?.theme ?? roundDefault.theme);
  return (
    <section
      className="mt-6 rounded-2xl border p-5"
      // F-A (v2.24): themed surface ⇒ themed ink (see StepLook).
      style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}
    >
      <h2 className="chrome-title text-xl">{dict.thePlace}</h2>
      <p className="mt-1 text-sm opacity-70">
        {dict.venuePhotoHint}
      </p>
      {photo ? (
        <div className="mt-3">
          {/* v2.23 Scope 4: the upload preview is the same 16/10
              banner + scrim + frosted chip as the guest and dashboard
              displays — the old 192×128 thumbnail was too small to
              judge whether the place reads. */}
          <div className="relative overflow-hidden rounded-2xl" style={{ background: pageTheme.bg }}>
            <Image
              src={photo}
              alt={selected ? venueName(selected, lang) : ""} // R2-2 H3: language-pure alt
              width={800}
              height={500}
              loading="lazy"
              unoptimized={isDataPhoto(photo)}
              className="block h-auto max-h-[60dvh] w-full object-contain"
            />
            <div className="photo-scrim absolute inset-0" aria-hidden />
            <p className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
              {dict.thePlace}
            </p>
          </div>
          <button
            type="button"
            onClick={removePhoto}
            className="btn-secondary mt-2 min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: `${pageTheme.gold}88` }}
          >
            {dict.remove}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="mt-3 min-h-11 w-full rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-50 sm:w-auto"
          style={{ borderColor: `${pageTheme.gold}88` }}
        >
          {uploading ? dict.pendingUploadingPhoto : dict.addVenuePhoto}
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept={PHOTO_ACCEPT}
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; onPhoto(f); }}
      />
    </section>
  );
}
