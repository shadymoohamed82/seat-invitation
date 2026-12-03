"use client";

/**
 * New event — pick a venue, name the event, set the date.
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
 *
 * Custom venue (v2.3): Step 1 gains a third card, "My own hall".
 * The host describes the place in his own words (Step 2a) — the
 * parser fills a structured form — checks the generated map side by
 * side with the photo (Step 2b), corrects small things with tap
 * controls, then picks a look (Step 3) and creates the event. The
 * custom venue is created WITH the event (one POST) — a host who
 * abandons the flow at 2b has created nothing. Custom halls from
 * earlier events are NOT listed here (v2.4, item 4): they are hidden
 * from the picker and reachable only through Duplicate, until host
 * accounts exist.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import CustomVenueEditor from "@/components/CustomVenueEditor";
import { ThemeToggle, CopyButton, ErrorNotice, SansDigits } from "@/components/ui";
import { fileToDataUrl, resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import { csrfHeaders } from "@/lib/host-client";
import { venueCity, venueName, venueTagline, translateKnownMessage, formatSeatCount, formatTableCount, guestNoun, seatNoun } from "@/lib/i18n";
import { parseVenueDescription, DEFAULT_HALL_SPEC, type HallSpec, type ParsedVenueDescription } from "@/lib/parse-venue";
import { generateLayout, layoutTablesToPreview, HALL_TYPE_DEFAULTS, type HallType } from "@/lib/custom-venue";
import { isDataPhoto } from "@/lib/photo-storage";
import { toDarkTheme, type TableWithSeats, type Venue, type VenueTheme } from "@/lib/types";
import type { TableSpec } from "@/lib/layout";

type Step = 1 | "describe" | "review" | 2;

export default function NewEventForm({
  venues,
  layouts,
}: {
  venues: Venue[];
  /** One layout preview per venue — the venue changes the SHAPE, so
   * each card shows its own map (v1.2). Custom venues draw their
   * stored generated map (v2.3). */
  layouts: Record<string, TableWithSeats[]>;
}) {
  const { dict, lang } = useLang();
  const router = useRouter();
  // v2.6 (P0-5, picker fix): the default hall is the FIRST card the
  // host sees — the Grand Hall (round tables) — not venues[0], which
  // the database returns alphabetically ("Banquet Hall" sorts first).
  // venues[0] made every fresh form a banquet by default: the
  // host-assigned note showed before anything was picked, and a host
  // who never tapped a card created a banquet by accident.
  const [venueId, setVenueId] = useState(
    venues.find((v) => v.id === "grand-hall")?.id ??
      venues.find((v) => v.layout === "round")?.id ??
      venues[0]?.id ??
      "",
  );
  // v1.5 (P1-1): the form used to arrive pre-filled with demo data
  // (Meridian Labs Annual Dinner, 2027-03-12) — a host who pressed
  // Create without looking shipped a demo event. The name and date
  // start empty now, with placeholders, like v1.4's Duplicate review
  // screen; the Create button stays disabled until both are set.
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  // v2.11 (Phase 3): a signed-in host may save the new event to
  // their account at creation ("save to my account"). The checkbox
  // only appears when signed in; anonymous creation is unchanged.
  const [signedIn, setSignedIn] = useState(false);
  const [saveToAccount, setSaveToAccount] = useState(true);
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { signedIn?: boolean } | null) => {
        if (!cancelled && data) setSignedIn(data.signedIn === true);
      })
      .catch(() => {
        // Anonymous creation works without the check.
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  // Meal options the host sets now (English + Arabic name each) — the
  // guest picks one at confirmation; the Arabic name is what the
  // Arabic invitation shows (v1.2 — P1-3).
  const [meals, setMeals] = useState<{ en: string; ar: string }[]>([
    { en: "Meat", ar: "لحوم" },
    { en: "Vegetarian", ar: "نباتي" },
  ]);
  const [inviteText, setInviteText] = useState("");
  // v2.6 (P0-5): the picker applies segment-correct defaults — a
  // gala starts private, a theatre starts on the gated general link,
  // a banquet starts host-assigned. The host can change the mode
  // below; the picker only pre-fills it, never locks it.
  const [linkMode, setLinkMode] = useState<"private" | "general">("private");
  // v2.8 Wave 2 — control dial at creation (§c.1): Instant is the default.
  const [pickMode, setPickMode] = useState<"instant" | "approval">("instant");
  // v2.6 (P0-6): the vision suggestion, when the host read a photo.
  // The suggestion is a TableSpec list + per-table confidence + what
  // the photo could not show — shown on the review screen, never
  // auto-published. The type is structural (the route's JSON shape)
  // so no server module is pulled into the client bundle.
  const [vision, setVision] = useState<{
    sources: { label: string; confidence: "clear" | "partial" | "guessed"; note?: string }[];
    couldNotShow: string[];
    warnings: string[];
    peopleVisible: boolean;
  } | null>(null);
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);
  // The host link, shown ONCE right after creation (v1.2 — P0-3): the
  // host must save it; only its hash is stored.
  const [created, setCreated] = useState<{
    eventId: string;
    eventName: string;
    hostLink: string;
    hostSecret: string;
    recoveryCode: string;
    // P1-8 (Wave 5): the signed-in account's claim failed — the event
    // is still theirs through the host link, and the panel says so.
    claimFailed: boolean;
  } | null>(null);
  // v2.6 (P0-1): the handover checklist — the host ticks each step
  // off as they save it. The deputy is named here, on the spot.
  const [deputyName, setDeputyName] = useState("");
  const [deputyLink, setDeputyLink] = useState<string | null>(null);
  const [deputyBusy, setDeputyBusy] = useState(false);
  const [deputyError, setDeputyError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(
    // Same default hall as venueId above (Grand Hall), not
    // venues[0] — the alphabetical first row is the Banquet Hall.
    venues.find((v) => v.id === "grand-hall")?.photo ??
      venues.find((v) => v.layout === "round")?.photo ??
      null,
  );
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const selected = venues.find((v) => v.id === venueId);

  // Two-step picker (v1.3): Step 1 the SHAPE, Step 2 the LOOK.
  // Presentation only — the venue data model and the API are untouched:
  // the shape choice picks that shape's default venue, the look choice
  // picks the venue itself. Existing events are unaffected.
  const [step, setStep] = useState<Step>(1);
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
  // v2.6 (P0-5): the five new hall types, each a seeded venue row
  // with its own generated map — "Gala — 120" is one tap.
  const hallTypeVenues = venues.filter((v) => v.hallType);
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
        : venue.id === "summit-hall"
          ? dict.themeLineCinema
          : dict.themeLineGrand;
  function pickVenue(venue: Venue) {
    setVenueId(venue.id);
    setPhoto(venue.photo);
  }

  // v2.6 (P0-5): picking a hall type applies its segment defaults.
  function pickHall(venue: Venue) {
    pickVenue(venue);
    if (venue.hallType) {
      const defaults = HALL_TYPE_DEFAULTS[venue.hallType as HallType];
      if (defaults) setLinkMode(defaults.linkMode);
    }
    setStep(2);
  }

  // v2.6 (P0-6): read the hall from the uploaded photo. The call runs
  // server-side (the key never reaches the browser). Without a key
  // the route answers 503 NO_KEY — the screen says so honestly and
  // the description flow stays right beside it, never a dead end.
  async function onReadPhoto() {
    if (!customPhoto || visionBusy) return;
    setVisionBusy(true);
    setVisionError(null);
    setError(null);
    try {
      const res = await fetch("/api/venues/vision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photo: customPhoto, description: description.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 503 && data.code === "NO_KEY") {
          setVisionError(dict.visionNoKey);
        } else {
          setVisionError(
            typeof data.error === "string"
              ? translateKnownMessage(data.error, dict)
              : dict.visionUnavailable,
          );
        }
        return;
      }
      const suggestion = data.suggestion as {
        tables: TableSpec[];
        spec: HallSpec;
        sources: { label: string; confidence: "clear" | "partial" | "guessed"; note?: string }[];
        couldNotShow: string[];
        warnings: string[];
        peopleVisible: boolean;
      };
      setVision({
        sources: suggestion.sources,
        couldNotShow: suggestion.couldNotShow,
        warnings: suggestion.warnings,
        peopleVisible: suggestion.peopleVisible,
      });
      setSpec(suggestion.spec);
      // The description's understood list stays as parsed (or stays
      // absent when the host read a photo with no description — the
      // vision panel below carries the per-table sources instead).
      setParsed((prev) => (prev ? { ...prev, spec: suggestion.spec } : prev));
      setCustomLayout(suggestion.tables);
      setSpecError(false);
      setStep("review");
    } catch {
      setVisionError(dict.visionUnavailable);
    } finally {
      setVisionBusy(false);
    }
  }

  // v2.6 (P0-1): name a deputy right on the handover screen — the
  // deputy link is shown once, like the host link.
  async function nameDeputy() {
    if (!created || !deputyName.trim() || deputyBusy) return;
    setDeputyBusy(true);
    setDeputyError(null);
    try {
      const res = await fetch(`/api/events/${created.eventId}/deputy?host=${encodeURIComponent(created.hostSecret)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: deputyName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeputyError(typeof data.error === "string" ? translateKnownMessage(data.error, dict) : dict.errorWhy);
        return;
      }
      const origin = window.location.origin;
      setDeputyLink(`${origin}/events/${created.eventId}?host=${encodeURIComponent(data.deputySecret)}`);
    } catch {
      setDeputyError(dict.errorWhy);
    } finally {
      setDeputyBusy(false);
    }
  }

  // --- Custom venue draft (v2.3) ------------------------------------
  // Kept in form state only: picking a built-in shape discards it
  // with no warning — it was never saved. Going back to Step 1 keeps
  // it, so the host never re-types a description.
  const [customActive, setCustomActive] = useState(false);
  const [description, setDescription] = useState("");
  const [customVenueName, setCustomVenueName] = useState("");
  const [customPhoto, setCustomPhoto] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedVenueDescription | null>(null);
  const [spec, setSpec] = useState<HallSpec>(DEFAULT_HALL_SPEC);
  const [customLayout, setCustomLayout] = useState<TableSpec[] | null>(null);
  const [customNotes, setCustomNotes] = useState<string[]>([]);
  const [specError, setSpecError] = useState(false);
  const [editingMap, setEditingMap] = useState(false);
  const [customTheme, setCustomTheme] = useState<VenueTheme>(
    roundDefault?.theme ?? {
      bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F",
      gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D",
    },
  );
  const customFileRef = useRef<HTMLInputElement>(null);
  const customPreview = customLayout ? layoutTablesToPreview(customLayout) : [];
  const customSeats = customLayout ? customLayout.reduce((n, t) => n + t.seats, 0) : 0;

  function drawHall(fromSpec: HallSpec): boolean {
    try {
      const made = generateLayout(fromSpec);
      setCustomLayout(made.tables);
      setCustomNotes(made.notes);
      setSpecError(false);
      return true;
    } catch (err) {
      setSpecError(true);
      // v2.5 (A1): the generator throws the SPECIFIC reason — show
      // it, never the generic "couldn't draw that hall". The one
      // internal failure ("This hall does not fit — …") is a
      // generator bug, not a user error, so it keeps the generic
      // message instead of leaking an internal detail.
      const thrown = err instanceof Error ? err.message : "";
      const reason = thrown.startsWith("This hall does not fit")
        ? dict.customDrawFailedWhy
        : thrown
          ? translateKnownMessage(thrown, dict)
          : dict.customDrawFailedWhy;
      setError({
        title: dict.customDrawFailed,
        reason,
        action: dict.customDrawFailedNext,
      });
      return false;
    }
  }

  function onDrawMyHall() {
    setError(null);
    let result: ParsedVenueDescription;
    try {
      result = parseVenueDescription(description);
    } catch {
      setError({
        title: dict.customDrawFailed,
        reason: translateKnownMessage(
          "That description is too long — at most 500 characters.",
          dict,
        ),
        action: dict.customDrawFailedNext,
      });
      return;
    }
    setParsed(result);
    setSpec(result.spec);
    if (drawHall(result.spec)) setStep("review");
  }

  function changeSpec(patch: Partial<HallSpec>) {
    const next = { ...spec, ...patch };
    setSpec(next);
    // Every change re-draws the map instantly; a failing spec keeps
    // the last good map and shows the reason (nothing goes live
    // from here — creation happens on the final form only).
    drawHall(next);
  }

  async function onCustomPhoto(file: File | undefined) {
    if (!file) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      setError({ title: dict.badFileTitle, reason: translateKnownMessage(problem, dict), action: dict.badFileNext });
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const resized = await resizePhotoFile(file);
      setCustomPhoto(await fileToDataUrl(resized));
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

  function startCustom() {
    setCustomActive(true);
    setStep("describe");
  }

  function backToShape() {
    setStep(1);
  }

  function discardCustom() {
    setCustomActive(false);
    setCustomLayout(null);
    setParsed(null);
    setSpec(DEFAULT_HALL_SPEC);
    setStep(1);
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
    if (customActive && (!customLayout || specError)) {
      setError({
        title: dict.customDrawFailed,
        reason: dict.customDrawFailedWhy,
        action: dict.customDrawFailedNext,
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
      const body: Record<string, unknown> = {
        name: name.trim(),
        date,
        linkMode,
        pickMode,
        mealOptions,
        mealOptionsAr,
        inviteText: inviteText.trim() || undefined,
      };
      if (customActive) {
        const hallName =
          customVenueName.trim() ||
          dict.customVenueNameDefault.replace("{seatCount}", formatSeatCount(customSeats, lang));
        body.venueId = undefined;
        body.customVenue = {
          name: hallName,
          layout: customLayout,
          photo: customPhoto,
          theme: customTheme,
        };
      } else {
        body.venueId = venueId;
      }
      if (signedIn && saveToAccount) body.saveToAccount = true;
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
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
      // Do NOT navigate away yet: the host link is shown here, at the
      // top (v2.4, item 3), and it also lives in the Host access
      // panel on the dashboard (v2.5, A15 — no longer "shown once").
      // The host saves it, then presses Continue to open the dashboard.
      setCreated({
        eventId: data.event.id,
        eventName: name.trim(),
        hostLink: data.hostLink,
        hostSecret: data.hostSecret,
        recoveryCode: data.recoveryCode ?? "",
        // P1-8 (Wave 5): the route returns `warning` only when a
        // signed-in account's claim failed. The server string is
        // English-only, so the panel renders the localized dict
        // string instead — only its PRESENCE is read here.
        claimFailed: Boolean(data.warning),
      });
      // Scroll TWICE (v2.6 UI): once here, in this tick, before
      // React commits — scrolling before the commit keeps scroll
      // anchoring from restoring the form's scroll position during
      // the commit (the panel was measured at scrollY 361, y -152.5,
      // even with the layout effect alone); and once in the layout
      // effect below, after the commit, so the checklist is at the
      // top whatever the browser did in between.
      // behavior "instant" (v2.6 UI): the page sets
      // scroll-behavior: smooth, so a plain scrollTo(0) ANIMATES —
      // the commit lands mid-animation and the browser clamps the
      // in-flight scroll to the new page's max (361px), leaving the
      // panel measured at y -152.5. Instant scroll cannot be
      // interrupted that way.
      window.scrollTo({ top: 0, behavior: "instant" });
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

  // v2.6 (P0-1): the handover checklist renders at the TOP of
  // the page — scroll there once it exists, or the host stays
  // staring at the bottom of the long form where Create was.
  // useLayoutEffect, not useEffect: it must run BEFORE paint —
  // a post-paint effect leaves a window where the panel is
  // measured while the page is still scrolled to the old form.
  useLayoutEffect(() => {
    if (created) window.scrollTo({ top: 0, behavior: "instant" });
  }, [created]);

  const stepTitle =
    step === 1
      ? dict.pickYourHall
      : step === "describe"
        ? dict.customVenueTitle
        : step === "review"
          ? dict.checkMapTitle
          : dict.chooseTheme;
  const stepEyebrow =
    step === 1
      ? dict.pickerStepShape
      : step === "describe"
        ? dict.stepDescribe
        : step === "review"
          ? dict.stepReview
          : dict.pickerStepTheme;

  // v2.4 (item 3): after creation the page IS the success panel —
  // the host link sits at the TOP, visible without scrolling on a
  // phone. It used to render at the bottom of the long form, below
  // the fold, where Shady lost it. (v2.5, A15: the link also lives
  // in the Host access panel on the dashboard — it is retrievable,
  // not "shown once".)
  if (created) {
    return (
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow" style={{ color: "#C9A227" }}>
              {dict.createEvent}
            </p>
            <h1 className="font-serif mt-2 text-4xl font-semibold">
              <SansDigits text={created.eventName} />
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </header>
        {/* v2.6 (P0-1): the success screen is a handover checklist,
            not a receipt — save the link, save the recovery code, name
            a deputy, send yourself a test guest link. The recovery code
            is shown ONCE here, like the host link. */}
        <div className="mt-6 space-y-4">
          <h2 className="font-serif text-2xl font-semibold">{dict.handoverTitle}</h2>
          {created.claimFailed && (
            <p
              data-testid="created-claim-warning"
              className="rounded-xl border p-3 text-sm font-bold"
              style={{ borderColor: "#8A1A2D", background: "#FDF0F0", color: "#8A1A2D" }}
            >
              {dict.claimNotSavedWarning}
            </p>
          )}
          <div
            data-testid="created-host-link"
            className="rounded-2xl border-2 p-5 shadow-md"
            style={{ borderColor: "#C9A227", background: "#FFFDF8" }}
          >
            <p className="text-sm font-bold">
              <span dir="ltr">1.</span> {dict.handoverStepSaveLink}
            </p>
            <p className="mt-1 text-sm font-bold" style={{ color: "#8A1A2D" }}>
              {dict.hostLinkSaveWarning}
            </p>
            <p className="mt-1 text-xs opacity-80">
              {dict.linkReopenable} — {dict.hostAccessWhat}
            </p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
              <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
                {created.hostLink}
              </code>
              <CopyButton text={created.hostLink} label={dict.copyLink} />
            </div>
          </div>
          {created.recoveryCode && (
            <div
              data-testid="created-recovery-code"
              className="rounded-2xl border-2 p-5 shadow-md"
              style={{ borderColor: "#C9A227", background: "#FFFDF8" }}
            >
              <p className="text-sm font-bold">
                <span dir="ltr">2.</span> {dict.handoverStepRecovery}
              </p>
              <p className="mt-1 text-sm opacity-80">{dict.recoveryCodeWhy}</p>
              <div className="mt-3 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
                <code className="min-w-0 flex-1 break-all text-center font-mono text-lg font-bold tracking-[0.15em]" dir="ltr">
                  {created.recoveryCode}
                </code>
                <CopyButton text={created.recoveryCode} label={dict.copyLink} />
              </div>
            </div>
          )}
          <div className="rounded-2xl border p-5" style={{ borderColor: "#C9A22744", background: "#FFFDF8" }}>
            <p className="text-sm font-bold">
              <span dir="ltr">3.</span> {dict.handoverStepDeputy}
            </p>
            <p className="mt-1 text-sm opacity-80">{dict.deputySecretWhy}</p>
            {deputyLink ? (
              <div className="mt-3">
                <p className="text-sm font-semibold">{dict.deputySet}</p>
                <div className="mt-2 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
                  <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
                    {deputyLink}
                  </code>
                  <CopyButton text={deputyLink} label={dict.copyLink} />
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={deputyName}
                  onChange={(e) => setDeputyName(e.target.value)}
                  placeholder={dict.deputyNamePlaceholder}
                  maxLength={120}
                  className="min-w-0 flex-1 rounded-xl border bg-white px-3 py-2.5 text-sm"
                  style={{ borderColor: "#C9A22766" }}
                />
                <button
                  type="button"
                  onClick={nameDeputy}
                  disabled={deputyBusy || !deputyName.trim()}
                  className="rounded-full border px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                  style={{ borderColor: "#C9A22788" }}
                >
                  {deputyBusy ? dict.loading : dict.deputySave}
                </button>
              </div>
            )}
            {deputyError && (
              <p className="mt-2 text-sm font-semibold text-red-800">{deputyError}</p>
            )}
          </div>
          <div className="rounded-2xl border p-5" style={{ borderColor: "#C9A22744", background: "#FFFDF8" }}>
            <p className="text-sm font-bold">
              <span dir="ltr">4.</span> {dict.handoverStepTestGuest}
            </p>
            <p className="mt-1 text-sm opacity-80">{dict.handoverTestGuestWhat}</p>
            <button
              type="button"
              onClick={() =>
                router.push(`/events/${created.eventId}/guests?host=${created.hostSecret}`)
              }
              className="mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.handoverGoGuests}
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              router.push(`/events/${created.eventId}?host=${created.hostSecret}`)
            }
            className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide"
          >
            {dict.hostGateButton}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {stepEyebrow}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
            {stepTitle}
          </h1>
          <p className="mt-2 text-sm opacity-70">{dict.venueNote}</p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {step === 1 ? (
        // Step 1 — the SHAPE. Three cards: round tables, cinema rows,
        // or "My own hall" (custom — describe it, we draw the map).
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {roundDefault && (
              <button
                key="shape-round"
                type="button"
                onClick={() => {
                  discardCustom();
                  pickVenue(roundDefault);
                  setStep(2);
                }}
                className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
                style={{
                  borderColor: shape === "round" && !customActive ? "#C9A227" : "#C9A22744",
                  boxShadow:
                    shape === "round" && !customActive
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
                  discardCustom();
                  pickVenue(cinemaDefault);
                  setStep(2);
                }}
                className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
                style={{
                  borderColor: shape === "cinema" && !customActive ? "#C9A227" : "#C9A22744",
                  boxShadow:
                    shape === "cinema" && !customActive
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
            {/* v2.6 (P0-5): the five new hall types — each card shows
                its REAL map and one line saying WHO it is for, not
                only what it looks like. Picking one applies its
                segment defaults (gala → private links, theatre →
                gated general link, banquet → host-assigned). */}
            {hallTypeVenues.map((venue) => (
              <button
                key={venue.id}
                type="button"
                onClick={() => {
                  discardCustom();
                  pickHall(venue);
                }}
                className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
                style={{
                  borderColor: venue.id === venueId && !customActive ? "#C9A227" : "#C9A22744",
                  boxShadow:
                    venue.id === venueId && !customActive
                      ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                      : undefined,
                }}
                aria-label={venueName(venue, lang)}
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
                    <SansDigits text={venueName(venue, lang)} />
                  </span>
                  <span className="block text-sm opacity-70">
                    {venueCity(venue, lang)} · {venue.capacity} {dict.guests}
                  </span>
                  <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                    {venueTagline(venue, lang)}
                  </span>
                </span>
              </button>
            ))}
            <button
              key="shape-custom"
              type="button"
              onClick={startCustom}
              className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
              style={{
                borderColor: customActive ? "#C9A227" : "#C9A22744",
                boxShadow: customActive
                  ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                  : undefined,
              }}
              aria-label={dict.customVenueCard}
            >
              <div className="flex min-h-[120px] items-center justify-center p-3" style={{ background: "#FAF6EF" }}>
                <span className="font-serif text-5xl" style={{ color: "#C9A227" }} aria-hidden>
                  ✎
                </span>
              </div>
              <span className="block p-4">
                <span className="block font-serif text-2xl font-semibold">
                  {dict.customVenueCard}
                </span>
                <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                  {dict.customVenueLine}
                </span>
              </span>
            </button>
          </div>
          {/* v2.4 (item 4): custom halls are HIDDEN from this picker —
              a custom hall described before on this deployment must
              not appear here for anyone (Shady's call: the v2.3
              "Saved halls" decision is reversed). A custom hall is
              reachable only through Duplicate, until host accounts
              exist. The v2.3.1 startup cleanup in demo.ts stays as a
              safety net for stray test halls. */}
        </>
      ) : step === "describe" ? (
        // Step 2a (custom only) — "Describe your place": photo first
        // (the place itself, not an afterthought), then free text.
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
      ) : step === "review" ? (
        // Step 2b (custom only) — "Check the map": photo + map side
        // by side, what was understood, the structured form, and the
        // correction editor. Nothing is saved yet.
        <section className="mt-8 space-y-4">
          <p>
            <button type="button" onClick={() => setStep("describe")} className="text-sm underline">
              ← {dict.customVenueTitle}
            </button>
          </p>
          {parsed && description.trim() && (
            <p className="text-sm opacity-80">
              {dict.youSaid} <span className="font-semibold">{description.trim()}</span>
            </p>
          )}
          {parsed?.suggestCinema && (
            <ErrorNotice
              title={dict.rowsSuggestion}
              onDismiss={() => setParsed(parsed ? { ...parsed, suggestCinema: false } : parsed)}
            />
          )}
          {customPhoto && (
            <div className="overflow-hidden rounded-2xl">
              <Image
                src={customPhoto}
                alt={customVenueName || dict.customVenueCard}
                width={800}
                height={500}
                loading="lazy"
                unoptimized={isDataPhoto(customPhoto)}
                className="w-full object-cover"
              />
              <p className="bg-white/60 px-4 py-2 text-sm font-semibold">{dict.thePlace}</p>
            </div>
          )}
          <div className="rounded-3xl shadow-xl">
            <SeatMap tables={customPreview} theme={previewTheme(customTheme)} />
          </div>
          <p className="text-center text-sm font-semibold">
            {formatSeatCount(customSeats, lang)}
            {" · "}
            {formatTableCount(customLayout?.length ?? 0, lang)}
          </p>
          {customNotes.map((note) => (
            <p key={note} className="text-center text-sm opacity-70">
              {translateKnownMessage(note, dict)}
            </p>
          ))}
          {parsed && parsed.guestCount !== null && parsed.guestCount > customSeats && (
            <p className="text-center text-sm opacity-70">
              {dict.guestCountNote
                .replace("{count}", String(parsed.guestCount))
                .replace("{guestWord}", guestNoun(parsed.guestCount, lang))
                .replace("{seats}", String(customSeats))
                .replace("{seatWord}", seatNoun(customSeats, lang))}
            </p>
          )}
          {vision && (
            <div className="rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
              <h2 className="font-serif text-xl font-semibold">{dict.visionTitle}</h2>
              <p className="mt-2 text-sm font-semibold">
                {dict.visionTablesFound.replace("{count}", String(vision.sources.length))}
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {vision.sources.map((src) => (
                  <li
                    key={src.label}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/5 p-3"
                    style={
                      src.confidence !== "clear"
                        ? { border: "2px solid #C9A227", borderRadius: "0.75rem" }
                        : undefined
                    }
                  >
                    <span>
                      <strong dir="ltr">{src.label}</strong> — {dict.visionFromPhoto}
                      {src.note ? <span className="opacity-70"> · {src.note}</span> : null}
                    </span>
                    <span className={src.confidence === "clear" ? "font-semibold" : "font-bold"}>
                      {src.confidence === "clear"
                        ? dict.visionConfidenceClear
                        : src.confidence === "partial"
                          ? dict.visionConfidencePartial
                          : dict.visionConfidenceGuessed}
                    </span>
                  </li>
                ))}
              </ul>
              {vision.sources.some((x) => x.confidence !== "clear") && (
                <p className="mt-3 text-sm font-semibold">{dict.visionCheckTable}</p>
              )}
              {vision.couldNotShow.length > 0 && (
                <div className="mt-3">
                  <p className="text-sm font-semibold">{dict.visionCouldNotShow}</p>
                  <ul className="mt-1 list-disc space-y-1 ps-5 text-sm opacity-80">
                    {vision.couldNotShow.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}
              {vision.peopleVisible && (
                <p className="mt-3 text-sm font-semibold">{dict.visionPeople}</p>
              )}
              {vision.warnings
                .filter((w) => !w.startsWith("The photo could not show:"))
                .filter((w) => !vision.sources.some((x) => w.startsWith(x.label)))
                .map((w) => (
                  <p key={w} className="mt-2 text-sm opacity-80">{w}</p>
                ))}
            </div>
          )}
          {parsed && parsed.contradictions.length > 0 && (
            <p className="rounded-xl border p-3 text-center text-sm font-semibold" style={{ borderColor: "#C9A22766" }}>
              {dict.contradictionFlag}
            </p>
          )}
          {parsed && parsed.unsupported.length > 0 && (
            <p className="rounded-xl border p-3 text-center text-sm font-semibold" style={{ borderColor: "#C9A22766" }}>
              {dict.unsupportedFlag}
            </p>
          )}
          {parsed?.capacityNote && parsed.guestCount !== null && parsed.guestCount <= customSeats && (
            <p className="text-center text-sm opacity-70">
              {dict.guestCountNote
                .replace("{count}", String(parsed.guestCount))
                .replace("{guestWord}", guestNoun(parsed.guestCount, lang))
                .replace("{seats}", String(customSeats))
                .replace("{seatWord}", seatNoun(customSeats, lang))}
            </p>
          )}
          {parsed?.stageMentioned && (
            <p className="text-center text-sm opacity-70">{dict.stageFixed}</p>
          )}
          {/* What we understood — each field marked understood or
              assumed; anything unused shown, never silently dropped. */}
          {parsed && (
            <div className="rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
              <h2 className="font-serif text-xl font-semibold">{dict.understoodTitle}</h2>
              <ul className="mt-3 space-y-1 text-sm">
                <UnderstoodRow label={dict.layoutRound} value={String(spec.roundTables)} understood={parsed.understood.roundTables} dict={dict} />
                <UnderstoodRow label={dict.seatsPerRound} value={String(spec.seatsPerRound)} understood={parsed.understood.seatsPerRound} dict={dict} />
                <UnderstoodRow label={dict.longTablesLabel} value={String(spec.longTables)} understood={parsed.understood.longTables} dict={dict} />
                <UnderstoodRow label={dict.seatsPerLong} value={String(spec.seatsPerLong)} understood={parsed.understood.seatsPerLong} dict={dict} />
                <UnderstoodRow label={dict.vipTablesLabel} value={String(spec.vipTables)} understood={parsed.understood.vipTables} dict={dict} />
                <UnderstoodRow label={dict.danceFloor} value={spec.danceFloor && spec.roundTables <= 8 ? "✓" : "—"} understood={parsed.understood.danceFloor} dict={dict} />
              </ul>
              {parsed.unparsed && (
                <p className="mt-3 text-sm opacity-70">
                  {dict.notUsedPart} {parsed.unparsed}
                </p>
              )}
              {!parsed.understood.roundTables &&
                !parsed.understood.longTables &&
                !parsed.understood.seatsPerRound && (
                  <p className="mt-3 text-sm opacity-70">{dict.couldNotRead}</p>
                )}
              {/* v2.5 (B): defaults are never silent — when anything
                  was assumed, the screen says so plainly and asks the
                  host to check the form below before continuing. */}
              {(Object.values(parsed.understood) as boolean[]).some((u) => !u) && (
                <p className="mt-3 rounded-xl border p-3 text-sm font-semibold" style={{ borderColor: "#C9A22766" }}>
                  {dict.assumedCheck}
                </p>
              )}
            </div>
          )}
          {/* The structured form — always present, fully editable;
              every change re-draws the map instantly. */}
          <div className="rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <StepperField
                label={dict.layoutRound}
                value={spec.roundTables}
                min={0}
                max={30}
                onChange={(v) => changeSpec({ roundTables: v })}
              />
              <SelectField
                label={dict.seatsPerRound}
                value={spec.seatsPerRound}
                options={[6, 8, 10, 12]}
                onChange={(v) => changeSpec({ seatsPerRound: v })}
              />
              <StepperField
                label={dict.longTablesLabel}
                value={spec.longTables}
                min={0}
                max={4}
                onChange={(v) => changeSpec({ longTables: v })}
              />
              <SelectField
                label={dict.seatsPerLong}
                value={spec.seatsPerLong}
                options={[10, 12, 14, 16, 18, 20]}
                onChange={(v) => changeSpec({ seatsPerLong: v })}
              />
              <StepperField
                label={dict.vipTablesLabel}
                value={spec.vipTables}
                min={0}
                max={4}
                onChange={(v) => changeSpec({ vipTables: v })}
              />
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={spec.danceFloor}
                  disabled={spec.roundTables > 8}
                  onChange={(e) => changeSpec({ danceFloor: e.target.checked })}
                />
                {dict.danceFloor}
              </label>
            </div>
            {spec.roundTables > 8 && (
              <p className="mt-3 text-sm opacity-70">{dict.noDanceFloorNote}</p>
            )}
            {specError && error && (
              <div className="mt-4">
                <ErrorNotice
                  title={error.title}
                  reason={error.reason}
                  action={error.action}
                  onDismiss={() => setError(null)}
                />
              </div>
            )}
          </div>
          {editingMap && customLayout ? (
            <CustomVenueEditor
              initialTables={customLayout}
              spec={spec}
              theme={previewTheme(customTheme)}
              onDone={(tables) => {
                setCustomLayout(tables);
                setEditingMap(false);
              }}
              onCancel={() => setEditingMap(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingMap(true)}
              className="w-full rounded-full border px-5 py-3 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.adjustMap}
            </button>
          )}
          <button
            type="button"
            onClick={() => setStep(2)}
            disabled={!customLayout || specError}
            className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
          >
            {dict.looksRight}
          </button>
        </section>
      ) : (
        // Step 2 — the LOOK. Built-in flow: one card per venue of the
        // chosen shape. Custom flow: the three round-venue looks for
        // the custom hall (Grand Hall by default).
        <>
          <p className="mt-8">
            <button
              type="button"
              onClick={() => (customActive ? setStep("review") : setStep(1))}
              className="text-sm underline"
            >
              ← {customActive ? dict.checkMapTitle : dict.backToShape}
            </button>
          </p>
          {selected?.hallType ? (
            <div className="mt-4 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
              <p className="font-serif text-2xl font-semibold">
                <SansDigits text={venueName(selected, lang)} />
              </p>
              <p className="mt-1 text-sm opacity-70">{venueTagline(selected, lang)}</p>
              <p className="mt-2 text-sm font-semibold">
                {formatSeatCount(selected.capacity, lang)}
                {" · "}
                {formatTableCount(layouts[selected.id]?.length ?? 0, lang)}
              </p>
              {selected.hallType === "theatre" && (
                <p className="mt-2 text-sm opacity-70">{dict.theatreLinkNote}</p>
              )}
              {selected.hallType === "banquet" && (
                <p className="mt-2 text-sm opacity-70">{dict.hostAssignedNote}</p>
              )}
              <p className="mt-2 text-sm opacity-70">
                {linkMode === "private" ? dict.linkPrivateGuide : dict.linkGeneralGuide}
              </p>
              <div className="mt-3 overflow-hidden rounded-2xl" style={{ background: previewTheme(selected.theme).bg }}>
                <SeatMap
                  tables={layouts[selected.id] ?? []}
                  theme={previewTheme(selected.theme)}
                  compact
                  showLegend={false}
                />
              </div>
            </div>
          ) : customActive ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {orderedVenues(venues.filter((v) => !v.isCustom && v.layout === "round")).map((venue) => (
                <button
                  key={venue.id}
                  type="button"
                  onClick={() => setCustomTheme(venue.theme)}
                  className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
                  style={{
                    borderColor:
                      JSON.stringify(venue.theme) === JSON.stringify(customTheme) ? "#C9A227" : "#C9A22744",
                    boxShadow:
                      JSON.stringify(venue.theme) === JSON.stringify(customTheme)
                        ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                        : undefined,
                  }}
                >
                  <div className="p-3" style={{ background: previewTheme(venue.theme).bg }}>
                    <SeatMap
                      tables={customPreview}
                      theme={previewTheme(venue.theme)}
                      compact
                      showLegend={false}
                    />
                  </div>
                  <span className="block p-4">
                    <span className="block font-serif text-2xl font-semibold">
                      <SansDigits text={venueName(venue, lang)} />
                    </span>
                    <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                      {themeLine(venue)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <>
              {shape === "cinema" && (
                <p className="mt-4 text-sm opacity-70">{dict.themeCinemaFixed}</p>
              )}
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {orderedVenues(venues.filter((venue) => !venue.isCustom && venue.layout === shape)).map((venue) => (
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
                        <SansDigits text={venueName(venue, lang)} />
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
        </>
      )}

      {/* Optional venue photo — organizer-provided only. Built-in
          flow: uploads to the selected venue. Custom flow: the photo
          lives in Step 2a instead, so this section hides. */}
      {!customActive && (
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
      )}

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
    </main>
  );
}

function UnderstoodRow({
  label,
  value,
  understood,
  dict,
}: {
  label: string;
  value: string;
  understood: boolean;
  dict: { assumed: string; understood: string };
}) {
  return (
    <li className="flex items-center justify-between gap-2">
      <span>
        {label}: <strong dir="ltr">{value}</strong>
      </span>
      <span className={understood ? "font-semibold" : "opacity-60"}>
        {understood ? dict.understood : dict.assumed}
      </span>
    </li>
  );
}

function StepperField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      <span className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="rounded-full border px-3 py-1.5 text-sm font-bold disabled:opacity-40"
          style={{ borderColor: "#C9A22788" }}
          aria-label="−"
        >
          −
        </button>
        <span className="min-w-8 text-center font-bold" dir="ltr">{value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="rounded-full border px-3 py-1.5 text-sm font-bold disabled:opacity-40"
          style={{ borderColor: "#C9A22788" }}
          aria-label="+"
        >
          +
        </button>
      </span>
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: number;
  options: number[];
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
        style={{ borderColor: "#C9A22766" }}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
