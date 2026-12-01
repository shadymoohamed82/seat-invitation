"use client";

/**
 * New event — Step 1: pick a venue, name the event, set the date.
 *
 * The venue card shows the venue's LAYOUT (a miniature twin map drawn
 * from the same layout data the booking engine uses) — the host sees
 * what he is choosing: tables, stage, dance floor, entrance. There is
 * deliberately no venue photo here: the organizer determines what his
 * venue looks like, and the build follows his request.
 *
 * A photo is OPTIONAL: the organizer can add one photo of his venue
 * (resized on his device before upload, served via next/image). When a
 * venue has no photo, everything still works — the layout is the venue.
 */
import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice } from "@/components/ui";
import { resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import type { TableWithSeats, Venue } from "@/lib/types";

export default function NewEventForm({
  venues,
  layoutTables,
}: {
  venues: Venue[];
  layoutTables: TableWithSeats[];
}) {
  const { dict } = useLang();
  const router = useRouter();
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const [name, setName] = useState("Meridian Labs Annual Dinner");
  const [date, setDate] = useState("2027-03-12T19:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  const [photo, setPhoto] = useState<string | null>(
    venues[0]?.photo ?? null,
  );
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const selected = venues.find((v) => v.id === venueId);

  function validate(): boolean {
    if (!name.trim()) {
      setError({
        title: dict.eventNameRequired,
        reason: dict.nameRequiredWhy,
        action: dict.nameRequired,
      });
      return false;
    }
    const d = new Date(date);
    if (!date || Number.isNaN(d.getTime())) {
      setError({
        title: dict.dateInvalid,
        reason: dict.dateInvalidWhy,
        action: dict.dateInvalid,
      });
      return false;
    }
    if (d.getTime() < Date.now()) {
      setError({
        title: dict.datePast,
        reason: dict.datePastWhy,
        action: dict.dateInvalid,
      });
      return false;
    }
    return true;
  }

  async function create() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), date, venueId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError({
          title: res.status === 429 ? dict.rateLimitedTitle : dict.errorTitle,
          reason: res.status === 429 ? dict.rateLimitedWhy : dict.errorWhy,
          action: res.status === 429 ? dict.rateLimitedNext : dict.errorNext,
        });
        return;
      }
      router.push(`/events/${data.event.id}`);
    } catch {
      setError({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setSaving(false);
    }
  }

  async function onPhoto(file: File | undefined) {
    if (!file || !selected) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      setError({ title: dict.badFileTitle, reason: problem, action: dict.badFileNext });
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const resized = await resizePhotoFile(file);
      const form = new FormData();
      form.append("photo", resized);
      const res = await fetch(`/api/venues/${selected.id}/photo`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? dict.error);
      setPhoto(data.photo);
    } catch (err) {
      setError({
        title: dict.badFileTitle,
        reason: err instanceof Error ? err.message : dict.errorWhy,
        action: dict.badFileNext,
      });
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    if (!selected) return;
    await fetch(`/api/venues/${selected.id}/photo`, { method: "DELETE" });
    setPhoto(null);
  }

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.newEventStep}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
            {dict.chooseVenue}
          </h1>
          <p className="mt-2 text-sm opacity-70">{dict.venueNote}</p>
        </div>
        <LanguageToggle />
      </header>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {venues.map((venue) => (
          <button
            key={venue.id}
            type="button"
            onClick={() => {
              setVenueId(venue.id);
              setPhoto(venue.photo);
            }}
            className="overflow-hidden rounded-2xl border bg-white text-start shadow-sm transition hover:shadow-md"
            style={{
              borderColor:
                venue.id === venueId ? "#C9A227" : "#C9A22744",
              boxShadow:
                venue.id === venueId
                  ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                  : undefined,
            }}
          >
            {/* Miniature twin map — the layout the host is choosing. */}
            <div className="p-3" style={{ background: venue.theme.bg }}>
              <SeatMap
                tables={layoutTables}
                theme={venue.theme}
                compact
                showLegend={false}
              />
            </div>
            <span className="block p-3">
              <span className="block font-serif text-lg font-semibold">
                {venue.name}
              </span>
              <span className="block text-xs opacity-70">
                {venue.city} · {venue.capacity} {dict.guests}
              </span>
              <span className="mt-1 block text-xs opacity-70">
                {venue.tagline}
              </span>
            </span>
          </button>
        ))}
      </div>

      {/* Optional venue photo — organizer-provided only. */}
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

      <div className="mt-6 space-y-4 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
        <label className="block">
          <span className="eyebrow opacity-70">{dict.eventName}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-2 w-full rounded-xl border bg-white px-4 py-3 font-serif text-xl"
            style={{ borderColor: "#C9A22766" }}
          />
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
        {selected && (
          <p className="text-sm opacity-70">
            {selected.theme.bg} · {selected.theme.ink} ·{" "}
            {selected.theme.gold}
          </p>
        )}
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
          onClick={create}
          disabled={saving || !name.trim() || !date}
          className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
        >
          {saving ? dict.loading : dict.createEvent}
        </button>
      </div>
    </main>
  );
}
