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
import type { NewEventFormState } from "./useNewEventForm";

export default function VenuePhotoSection({ form }: { form: NewEventFormState }) {
  const { dict, selected, photo, uploading, fileRef, onPhoto, removePhoto } = form;
  return (
    <section
      className="mt-6 rounded-2xl border bg-white/60 p-5"
      style={{ borderColor: "#C9A22744" }}
    >
      <h2 className="font-serif text-xl font-semibold">{dict.thePlace}</h2>
      <p className="mt-1 text-sm opacity-70">
        {dict.venuePhotoHint}
      </p>
      {photo ? (
        <div className="mt-3 flex items-center gap-3">
          <Image
            src={photo}
            alt={selected?.name ?? ""}
            width={192}
            height={128}
            loading="lazy"
            unoptimized={isDataPhoto(photo)}
            className="h-24 w-36 rounded-xl object-cover"
          />
          <button
            type="button"
            onClick={removePhoto}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.remove}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="mt-3 rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
          style={{ borderColor: "#C9A22788" }}
        >
          {uploading ? dict.loading : dict.addVenuePhoto}
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => onPhoto(e.target.files?.[0])}
      />
    </section>
  );
}
