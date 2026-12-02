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
import { useTheme } from "next-themes";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { ThemeToggle, CopyButton, ErrorNotice } from "@/components/ui";
import { resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import { venueCity, venueName, translateKnownMessage } from "@/lib/i18n";
import { toDarkTheme, type TableWithSeats, type Venue, type VenueTheme } from "@/lib/types";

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
  // v1.5 (P1-1): the form used to arrive pre-filled with demo data
  // (Meridian Labs Annual Dinner, 2027-03-12) — a host who pressed
  // Create without looking shipped a demo event. The name and date
  // start empty now, with placeholders, like v1.4's Duplicate review
  // screen; the Create button stays disabled until both are set.
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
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
    { en: "Meat", ar: "لحوم" },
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

  // Two-step picker (v1.3): Step 1 the SHAPE, Step 2 the LOOK.
  // Presentation only — the venue data model and the API are untouched:
  // the shape choice picks that shape's default venue, the look choice
  // picks the venue itself. Existing events are unaffected.
  const [step, setStep] = useState<1 | 2>(1);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  // The mini maps are previews of what the guest will see — in dark
  // mode they preview the dark-derived palette, not the light one.
  const previewTheme = (t: VenueTheme) => (dark ? toDarkTheme(t) : t);
  const shape = selected?.layout ?? "round";
  // The shape preview shows the CANONICAL venue of that shape — the
  // Grand Hall for round tables (the demo venue, the classic dinner
  // look), the Summit Hall for cinema rows. NOT the first venue the
  // database happens to return: that is the Metropolitan Ballroom
  // (black & gold), and a dark map would make "round tables" look
  // like a dark theme instead of a shape. Falls back gracefully if
  // a venue id is ever missing.
  const roundDefault =
    venues.find((v) => v.id === "grand-hall") ??
    venues.find((v) => v.layout === "round") ??
    venues[0];
  const cinemaDefault =
    venues.find((v) => v.id === "summit-hall") ??
    venues.find((v) => v.layout === "cinema");
  // Step 2 lists themes in the product's own order (Grand Hall first,
  // the demo look) — not the database's alphabetical order.
  const VENUE_ORDER = ["grand-hall", "metropolitan-ballroom", "garden-terrace", "summit-hall"];
  const orderOf = (id: string) => {
    const i = VENUE_ORDER.indexOf(id);
    return i === -1 ? VENUE_ORDER.length : i;
  };
  const orderedVenues = (list: Venue[]) =>
    [...list].sort((a, b) => orderOf(a.id) - orderOf(b.id));
  const themeLine = (venue: Venue) =>
    venue.id === "metropolitan-ballroom"
      ? dict.themeLineBlackGold
      : venue.id === "garden-terrace"
        ? dict.themeLineGarden
        : dict.themeLineGrand;
  function pickVenue(venue: Venue) {
    setVenueId(venue.id);
    setPhoto(venue.photo);
  }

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
        reason: dict.mealRequired,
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
      setError({ title: dict.badFileTitle, reason: translateKnownMessage(problem, dict), action: dict.badFileNext });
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
        reason: err instanceof Error ? translateKnownMessage(err.message, dict) : dict.errorWhy,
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
            {step === 1 ? dict.pickerStepShape : dict.pickerStepTheme}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
            {step === 1 ? dict.chooseVenue : dict.chooseTheme}
          </h1>
          <p className="mt-2 text-sm opacity-70">{dict.venueNote}</p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {step === 1 ? (
        // Step 1 — the SHAPE. Two cards only: round tables or cinema
        // rows. The three near-identical round-table cards are gone
        // (v1.2 — P0-2): the venue changes the shape, and one card
        // per shape is all a host can tell apart. Each card's one
        // line says exactly what the shape changes.
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {roundDefault && (
            <button
              key="shape-round"
              type="button"
              onClick={() => {
                pickVenue(roundDefault);
                setStep(2);
              }}
              className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
              style={{
                borderColor: shape === "round" ? "#C9A227" : "#C9A22744",
                boxShadow:
                  shape === "round"
                    ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                    : undefined,
              }}
              aria-label={dict.layoutRound}
            >
              <div className="p-3" style={{ background: previewTheme(roundDefault.theme).bg }}>
                <SeatMap
                  tables={layouts[roundDefault.id] ?? []}
                  theme={previewTheme(roundDefault.theme)}
                  compact
                  showLegend={false}
                />
              </div>
              <span className="block p-4">
                <span className="block font-serif text-2xl font-semibold">
                  {dict.layoutRound}
                </span>
                <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                  {dict.shapeRound}
                </span>
              </span>
            </button>
          )}
          {cinemaDefault && (
            <button
              key="shape-cinema"
              type="button"
              onClick={() => {
                pickVenue(cinemaDefault);
                setStep(2);
              }}
              className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
              style={{
                borderColor: shape === "cinema" ? "#C9A227" : "#C9A22744",
                boxShadow:
                  shape === "cinema"
                    ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                    : undefined,
              }}
              aria-label={dict.layoutCinema}
            >
              <div className="p-3" style={{ background: previewTheme(cinemaDefault.theme).bg }}>
                <SeatMap
                  tables={layouts[cinemaDefault.id] ?? []}
                  theme={previewTheme(cinemaDefault.theme)}
                  compact
                  showLegend={false}
                />
              </div>
              <span className="block p-4">
                <span className="block font-serif text-2xl font-semibold">
                  {dict.layoutCinema}
                </span>
                <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                  {dict.shapeCinema}
                </span>
              </span>
            </button>
          )}
        </div>
      ) : (
        // Step 2 — the LOOK. One card per venue of the chosen shape:
        // the theme is the only thing that changes now, and each card's
        // one line says which look it is. Cinema has a single look —
        // its dark theme is fixed, and the line says so.
        <>
          <p className="mt-8">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="text-sm underline"
            >
              ← {dict.backToShape}
            </button>
          </p>
          {shape === "cinema" && (
            <p className="mt-4 text-sm opacity-70">{dict.themeCinemaFixed}</p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {orderedVenues(venues.filter((venue) => venue.layout === shape)).map((venue) => (
                <button
                  key={venue.id}
                  type="button"
                  onClick={() => pickVenue(venue)}
                  className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
                  style={{
                    borderColor:
                      venue.id === venueId ? "#C9A227" : "#C9A22744",
                    boxShadow:
                      venue.id === venueId
                        ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                        : undefined,
                  }}
                >
                  <div className="p-3" style={{ background: previewTheme(venue.theme).bg }}>
                    <SeatMap
                      tables={layouts[venue.id] ?? []}
                      theme={previewTheme(venue.theme)}
                      compact
                      showLegend={false}
                    />
                  </div>
                  <span className="block p-4">
                    <span className="block font-serif text-2xl font-semibold">
                      {venueName(venue, lang)}
                    </span>
                    <span className="block text-sm opacity-70">
                      {venueCity(venue, lang)} · {venue.capacity} {dict.guests}
                    </span>
                    <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                      {themeLine(venue)}
                    </span>
                  </span>
                </button>
              ))}
          </div>
        </>
      )}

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
            placeholder={dict.duplicateNewNamePlaceholder}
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
          <>
            <button
              type="button"
              onClick={create}
              disabled={saving || !name.trim() || !date}
              className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
            >
              {saving ? dict.loading : dict.createEvent}
            </button>
            {(!name.trim() || !date) && (
              <p className="mt-2 text-center text-xs opacity-60">
                {dict.createNeedsDetails}
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
