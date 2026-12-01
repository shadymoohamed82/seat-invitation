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
import { CopyButton, ErrorNotice } from "@/components/ui";
import { resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import { venueCity, venueName, venueTagline } from "@/lib/i18n";
import type { TableWithSeats, Venue } from "@/lib/types";

export default function NewEventForm({
  venues,
  layouts,
}: {
  venues: Venue[];
  /** One layout preview per venue — the venue changes the SHAPE, so
   * each card shows its own map (v1.2). */
  layouts: Record<string, TableWithSeats[]>;
}) {
  const { dict, lang } = useLang();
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
  // Meal options the host sets now (English + Arabic name each) — the
  // guest picks one at confirmation; the Arabic name is what the Arabic
  // invitation shows (v1.2 — P1-3).
  const [meals, setMeals] = useState<{ en: string; ar: string }[]>([
    { en: "Meat", ar: "لحم" },
    { en: "Vegetarian", ar: "نباتي" },
  ]);
  const [inviteText, setInviteText] = useState("");
  // The host link, shown ONCE right after creation (v1.2 — P0-3): the
  // host must save it; only its hash is stored.
  const [created, setCreated] = useState<{
    eventId: string;
    hostLink: string;
    hostSecret: string;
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
    if (meals.filter((m) => m.en.trim()).length < 1) {
      setError({
        title: dict.errorTitle,
        reason: "At least one meal option is required — the guest picks one when they confirm.",
        action: dict.errorNext,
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
      const mealOptions = meals.map((m) => m.en.trim()).filter(Boolean);
      const mealOptionsAr = meals.map((m) => m.ar.trim());
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          date,
          venueId,
          mealOptions,
          mealOptionsAr,
          inviteText: inviteText.trim() || undefined,
        }),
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
      // Do NOT navigate away yet: the host link is shown once, here.
      // The host saves it, then presses Continue to open the dashboard.
      setCreated({
        eventId: data.event.id,
        hostLink: data.hostLink,
        hostSecret: data.hostSecret,
      });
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
            {/* Miniature twin map — the layout the host is choosing.
                Each venue draws its OWN shape (round tables vs cinema
                rows), so the cards are genuinely different (v1.2). */}
            <div className="p-3" style={{ background: venue.theme.bg }}>
              <SeatMap
                tables={layouts[venue.id] ?? []}
                theme={venue.theme}
                compact
                showLegend={false}
              />
            </div>
            <span className="block p-3">
              <span className="block font-serif text-lg font-semibold">
                {venueName(venue, lang)}
              </span>
              <span className="block text-xs opacity-70">
                {venueCity(venue, lang)} · {venue.capacity} {dict.guests}
              </span>
              {/* Plain line saying what this venue changes: shape + seats. */}
              <span className="mt-1 block text-xs font-semibold" style={{ color: "#8A6D1B" }}>
                {venue.layout === "cinema" ? dict.shapeCinema : dict.shapeRound}
              </span>
              <span className="mt-1 block text-xs opacity-70">
                {venueTagline(venue, lang)}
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
        {/* Meal options — English name + Arabic name each. The guest
            picks one at confirmation; the Arabic invitation shows the
            Arabic name (v1.2 — P1-3). */}
        <div className="block">
          <span className="eyebrow opacity-70">{dict.mealOptions}</span>
          <div className="mt-2 space-y-2">
            {meals.map((meal, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  value={meal.en}
                  onChange={(e) =>
                    setMeals(meals.map((m, j) => (j === i ? { ...m, en: e.target.value } : m)))
                  }
                  placeholder="Meat"
                  aria-label={`${dict.mealOptions} (English)`}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  style={{ borderColor: "#C9A22766" }}
                />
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
        </div>
        <label className="block">
          <span className="eyebrow opacity-70">{dict.inviteText}</span>
          <input
            value={inviteText}
            onChange={(e) => setInviteText(e.target.value)}
            placeholder={dict.inviteTextHint}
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
        {created ? (
          <div
            className="rounded-2xl border bg-white p-5"
            style={{ borderColor: "#C9A227" }}
          >
            <h2 className="font-serif text-xl font-semibold">{dict.hostLink}</h2>
            <p className="mt-1 text-sm opacity-80">{dict.hostGateCreated}</p>
            <p className="mt-2 text-sm opacity-80">{dict.hostAccessWhat}</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
              <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
                {created.hostLink}
              </code>
              <CopyButton text={created.hostLink} label={dict.copyLink} />
            </div>
            <button
              type="button"
              onClick={() =>
                router.push(`/events/${created.eventId}?host=${created.hostSecret}`)
              }
              className="btn-gold mt-4 w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide"
            >
              {dict.hostGateButton}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={create}
            disabled={saving || !name.trim() || !date}
            className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
          >
            {saving ? dict.loading : dict.createEvent}
          </button>
        )}
      </div>
    </main>
  );
}
