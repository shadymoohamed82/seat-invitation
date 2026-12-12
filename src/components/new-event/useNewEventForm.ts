"use client";

/**
 * New-event form state + actions (Wave 6 P2 split of NewEventForm.tsx).
 *
 * This hook owns EVERYTHING the old 1817-line NewEventForm.tsx owned
 * except the JSX: the venue picker state, the custom-hall draft
 * (describe → review), the vision suggestion, the photo uploads, the
 * creation POST, and the handover (host link, recovery code, deputy).
 * The composer (NewEventForm.tsx) only renders; a section never
 * fetches. Moved verbatim — no copy, class, endpoint, or timing
 * change. The pure derivations live in newEventDerived.ts.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { fileToDataUrl, resizePhotoFile, validatePhotoFile } from "@/lib/photo";
import { csrfHeaders } from "@/lib/host-client";
import { DRAW_FAILED_NOTICE_EN, translateKnownMessage } from "@/lib/i18n-client";
import { parseVenueDescription, DEFAULT_HALL_SPEC, type HallSpec, type ParsedVenueDescription } from "@/lib/shared/venue-parsing";
import { VISION_TIMEOUT_MS } from "@/lib/shared/vision-provider";
import { generateLayout, layoutTablesToPreview, HALL_TYPE_DEFAULTS, OFFERED_HALL_TYPES, type GeneratedLayout, type HallType } from "@/lib/shared/layout-generation";
import { toDarkTheme, type Venue, type VenueTheme } from "@/lib/types";
import type { TableSpec } from "@/lib/types";
import type { TemplateSnapshot } from "@/lib/templates";
import {
  publishAiPanelPreviewFacts,
  registerAiPanelApproveHandler,
  registerAiPanelViewHandler,
  takeAiPanelPrefill,
} from "@/lib/ai-panel-bridge";
import {
  applyEventTypePreset,
  buildCreateBody,
  EVENT_TYPE_KEYS,
  orderedVenues as orderVenues,
  orderHallTypeVenues,
  resolveCreationDefaults,
  snapshotLayoutMatchesLiveVenue,
  stepEyebrowFor,
  stepTitleFor,
  templateSnapshotFill,
  themeLineFor,
  validateInputs,
  type EventTypeKey,
  type MealDraft,
  type NewEventError,
  type NewEventStep,
  type OrganizerEventDefaults,
  type TemplateFormFill,
  type VisionState,
} from "./newEventDerived";

export interface CreatedEvent {
  eventId: string;
  eventName: string;
  hostLink: string;
  hostSecret: string;
  recoveryCode: string;
  // P1-8 (Wave 5): the signed-in account's claim failed — the event
  // is still theirs through the host link, and the panel says so.
  claimFailed: boolean;
}

export type NewEventFormState = ReturnType<typeof useNewEventForm>;

/**
 * Is the page in dark mode right now? Read from the <html> class, not
 * from next-themes' useTheme().
 *
 * v2.24 (F-A follow-up): the form's useTheme() returned the
 * no-provider fallback (resolvedTheme undefined) while the toggle in
 * the SAME component tree read "dark" — the production bundle carries
 * two full copies of the next-themes module (layout chunk + page
 * chunk), so the two calls bind to two different contexts. The
 * <html> .dark class is what globals.css actually keys on, and
 * next-themes' own blocking script sets it before first paint, so it
 * is the ground truth. A MutationObserver keeps it live when the
 * toggle flips the theme. The duplicated-module root cause (which
 * also affects GeneralLinkForm/SettingsForm's dark branches) is a
 * bundler-level fix, outside this file — flagged to the coordinator.
 */
export function isHtmlDark(doc: Document = document): boolean {
  return doc.documentElement.classList.contains("dark");
}

/**
 * Pin the created host-link card to the top of the viewport.
 *
 * v2.27: the card belongs at 0 <= y < 200 (the harness's bound —
 * the host must save this link without scrolling). Returns true
 * when the card exists, whether or not a scroll was needed, false
 * when it does not exist yet. `doc` is injected so tests can pass
 * a fake document. The scroll is explicit behavior "instant": the
 * page sets scroll-behavior smooth, and an "instant" scroll must
 * never animate — a smooth scroll is exactly what the v2.27 tail
 * is made of.
 */
export function pinCreatedHostLinkCard(
  doc: Pick<Document, "querySelector">,
): boolean {
  const card = doc.querySelector('[data-testid="created-host-link"]');
  if (!card) return false;
  const y = card.getBoundingClientRect().y;
  if (y < 0 || y >= 200) {
    card.scrollIntoView({ behavior: "instant", block: "start" });
  }
  return true;
}

function useHtmlDark(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const update = () => setDark(isHtmlDark(document));
    update();
    const observer = new MutationObserver(update);
    observer.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

export function useNewEventForm(
  venues: Venue[],
  defaults?: OrganizerEventDefaults,
) {
  const { dict, lang } = useLang();
  const router = useRouter();
  // Step 2 (integration round): the signed-in organizer's saved
  // defaults arrive as INITIAL state — resolved server-side by
  // /events/new, so they are present at first paint, before any
  // host edit or template fetch can resolve. There is no late
  // application to race: a template picked afterwards overwrites
  // them (template wins, applyTemplate below), a host edit
  // afterwards wins over them, and a later type tap respects them
  // (they count as touched). No defaults (or anonymous) → today's
  // built-ins, byte-identical (resolveCreationDefaults).
  const creationDefaults = resolveCreationDefaults(venues, defaults);
  // v2.6 (P0-5, picker fix): the default hall is the FIRST card the
  // host sees — the Grand Hall (round tables) — not venues[0], which
  // the database returns alphabetically ("Banquet Hall" sorts first).
  // venues[0] made every fresh form a banquet by accident.
  const [venueId, setVenueId] = useState(() => creationDefaults.venueId);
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
  const [error, setError] = useState<NewEventError | null>(null);
  // Meal options the host sets now (English + Arabic name each) — the
  // guest picks one at confirmation; the Arabic name is what the
  // Arabic invitation shows (v1.2 — P1-3).
  // Phase 3 (M2): zero options is valid now — no meals means the
  // guest just confirms attendance. DEFAULT_MEALS is the shared
  // two-meal default (see newEventDerived).
  const [meals, setMeals] = useState<MealDraft[]>(() => creationDefaults.meals);
  // Phase 3 (M2) — the event-type preset + the no-hall choice.
  // `eventType` is the preset label (flagship "annual-dinner"
  // pre-selected); `noHall` is a first-class Step-1 choice. `touched`
  // records which settings the host set by HAND, so re-picking a
  // type re-fills only the untouched ones (applyEventTypePreset) —
  // a preset suggests, it never overwrites a hand edit. Preset
  // application itself never marks a field touched (it is a
  // suggestion, not a hand edit); the wrapped setters below do.
  const [eventType, setEventType] = useState<EventTypeKey>(
    () => creationDefaults.eventType,
  );
  const [noHall, setNoHall] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<string>>(
    () => new Set(creationDefaults.touched),
  );
  function markTouched(field: string) {
    setTouched((prev) => (prev.has(field) ? prev : new Set(prev).add(field)));
  }
  function setMealsTouched(next: MealDraft[]) {
    markTouched("meals");
    setMeals(next);
  }
  function setLinkModeTouched(v: "private" | "general") {
    markTouched("linkMode");
    setLinkMode(v);
  }
  function setPickModeTouched(v: "instant" | "approval") {
    markTouched("pickMode");
    setPickMode(v);
  }
  function setDoorModeTouched(v: "qr" | "name-list") {
    markTouched("doorMode");
    setDoorMode(v);
  }
  /** Pick a type: fill the preset's suggestions into every setting
   * the host has NOT touched by hand. Touched settings stay exactly
   * as the host left them — including a hand-picked "No hall". */
  function pickEventType(type: EventTypeKey) {
    const next = applyEventTypePreset(
      type,
      touched,
      { noHall, meals, linkMode, pickMode, doorMode },
    );
    setEventType(type);
    setNoHall(next.noHall);
    setMeals(next.meals);
    setLinkMode(next.linkMode);
    setPickMode(next.pickMode);
    setDoorMode(next.doorMode);
  }
  const [inviteText, setInviteText] = useState("");
  // Direction 3, stage 1: the host approved an AI draft into the
  // invitation field — carried to the create body for the audit row.
  const [aiApproved, setAiApproved] = useState(false);
  // v2.6 (P0-5): the picker applies segment-correct defaults — a
  // gala starts private, a banquet starts host-assigned. The host
  // can change the mode below; the picker only pre-fills it, never
  // locks it.
  const [linkMode, setLinkMode] = useState<"private" | "general">("private");
  // v2.8 Wave 2 — control dial at creation (§c.1): Instant is the default.
  const [pickMode, setPickMode] = useState<"instant" | "approval">("instant");
  // Full-team round, Phase 2, door mode — design §1: how the door
  // team lets guests in. QR-required is the default (today's
  // behaviour); name-list is the explicit opt-in, with the risk
  // sentence on the option itself. Carried into buildCreateBody.
  const [doorMode, setDoorMode] = useState<"qr" | "name-list">(
    () => creationDefaults.doorMode,
  );
  // v2.6 (P0-6): the vision suggestion, when the host read a photo.
  // The suggestion is a TableSpec list + per-table confidence + what
  // the photo could not show — shown on the review screen, never
  // auto-published. The type is structural (the route's JSON shape)
  // so no server module is pulled into the client bundle.
  const [vision, setVision] = useState<VisionState | null>(null);
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);
  // The host link, shown ONCE right after creation (v1.2 — P0-3): the
  // host must save it; only its hash is stored.
  const [created, setCreated] = useState<CreatedEvent | null>(null);
  // v2.6 (P0-1): the handover checklist — the host ticks each step
  // off as they save it. The deputy is named here, on the spot.
  const [deputyName, setDeputyName] = useState("");
  const [deputyLink, setDeputyLink] = useState<string | null>(null);
  const [deputyBusy, setDeputyBusy] = useState(false);
  const [deputyError, setDeputyError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(() => creationDefaults.photo);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Template library (Variant 2): the template the picker filled
  // from, and the settings it carried that the form has no controls
  // for (seat cap, general-open, auto-approve-clean, approval
  // expectation, questions, theme override). The visible fill
  // (hall, meals, modes) lands in ordinary form state above and
  // stays editable; these carried settings ride into buildCreateBody
  // only. Clearing the template forgets the id + these settings —
  // the visible fill stays as the host sees it (a copy, not a link).
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templateCarried, setTemplateCarried] = useState<TemplateFormFill["carried"] | null>(null);

  function applyTemplate(snapshot: TemplateSnapshot, id: string) {
    const fill = templateSnapshotFill(snapshot);
    // A template is a host choice: its fill counts as hand-touched,
    // so a later type re-pick does not overwrite it. The hall pick
    // below (pickVenue / the custom branch) marks "hall" touched.
    setMealsTouched(fill.meals);
    setInviteText(fill.inviteText);
    setLinkModeTouched(fill.linkMode);
    setPickModeTouched(fill.pickMode);
    setDoorModeTouched(fill.doorMode);
    // Step 3 (E P1): highlight the type the template was saved
    // from — before this the flagship stayed highlighted though the
    // settings were the template's. The fill above already counts as
    // hand-touched (see the comment at the top of this function), so
    // a later type re-pick changes the label the host tapped but
    // refills none of the template's settings.
    setEventType(fill.eventType);
    setTemplateCarried(fill.carried);
    setTemplateId(id);
    // Step 6 (integration round, D5): a seating-off template needs
    // NO branch here — the fill keeps the hall (the venue is picked
    // below exactly as a seated template's would be) and the
    // carried seatingOff rides into buildCreateBody, so the new
    // event is born with that venue and zero tables. The picker
    // banner names the seating-off state so the host can see what
    // they got before pressing Create.
    // Step 1 (integration round): applying a template NEVER moves
    // the wizard — one tap fills the form in place and the host
    // stays on step 1, moving forward with the existing step
    // controls. The old setStep jumps (2 / "review") landed the
    // host on StepLook's venue-card grid — the "another templates
    // page" of the live bug report.
    const hall = fill.hall;
    if (hall === null) {
      // Phase 3 (M6): a hall-less template fills "no hall" — the
      // form sends neither venueId nor customVenue (buildCreateBody,
      // noHall), and Step 2 already renders its no-hall branch.
      // The fill counts as hand-touched (like the hall pick below),
      // so a later type re-pick does not overwrite it.
      markTouched("hall");
      setNoHall(true);
      setCustomActive(false);
      setCustomLayout(null);
      return;
    }
    if (hall.kind === "builtin") {
      const venue = venues.find((v) => v.id === hall.venueId);
      // D6 (locked 2026-12-08): a template applies the hall EXACTLY
      // AS SAVED. The live venue row is re-used only when the saved
      // layout matches it — the hall was never reshaped. A reshaped
      // hall, or a venue retired since the template was saved,
      // falls through to the custom copy below, which draws the
      // snapshot layout exactly as saved instead of the stock hall.
      if (venue && snapshotLayoutMatchesLiveVenue(hall.layout, venue)) {
        setCustomActive(false);
        setCustomLayout(null);
        pickVenue(venue);
        return;
      }
    }
    markTouched("hall");
    setNoHall(false);
    setCustomActive(true);
    setCustomVenueName(hall.venueName);
    setCustomLayout(hall.layout);
    setCustomTheme(hall.theme);
    setCustomPhoto(hall.photo);
    setParsed(null);
    setSpec(DEFAULT_HALL_SPEC);
  }

  function clearTemplate() {
    setTemplateId(null);
    setTemplateCarried(null);
  }

  const selected = venues.find((v) => v.id === venueId);

  // Two-step picker (v1.3): Step 1 the SHAPE, Step 2 the LOOK.
  // Presentation only — the venue data model and the API are untouched:
  // the shape choice picks that shape's default venue, the look choice
  // picks the venue itself. Existing events are unaffected.
  const [step, setStep] = useState<NewEventStep>(1);
  const dark = useHtmlDark();
  // The mini maps are previews of what the guest will see — in dark
  // mode they preview the dark-derived palette, not the light one.
  const previewTheme = (t: VenueTheme) => (dark ? toDarkTheme(t) : t);
  const shape = selected?.layout ?? "round";
  // The shape preview shows the CANONICAL venue of that shape — the
  // Grand Hall for round tables (the demo venue, the classic dinner
  // look). NOT the first venue the database happens to return: that
  // is the Metropolitan Ballroom (black & gold), and a dark map would
  // make "round tables" look like a dark theme instead of a shape.
  // Falls back gracefully if a venue id is ever missing. v2.23: the
  // cinema shape was retired, so there is no second shape card.
  const roundDefault =
    venues.find((v) => v.id === "grand-hall") ??
    venues.find((v) => v.layout === "round") ??
    venues[0];
  // v2.6 (P0-5): the four hall types, each a seeded venue row
  // with its own generated map — "Gala — 120" is one tap. Retired
  // hall types on old rows are never offered (OFFERED_HALL_TYPES).
  // v2.23 (F16): the cards render in the approved picker order —
  // Gala, Cabaret, Garden, Banquet — not the database's alphabetical
  // order (Banquet Hall would sort first).
  const hallTypeVenues = orderHallTypeVenues(
    venues.filter(
      (v) => v.hallType && (OFFERED_HALL_TYPES as string[]).includes(v.hallType),
    ),
  );
  const orderedVenues = (list: Venue[]) => orderVenues(list);
  const themeLine = (venue: Venue) => themeLineFor(venue, dict);
  function pickVenue(venue: Venue) {
    // A hall pick is a hand choice: it clears "No hall" and marks
    // the hall touched, so a later type re-pick keeps the hall.
    markTouched("hall");
    setNoHall(false);
    setVenueId(venue.id);
    setPhoto(venue.photo);
  }

  // v2.6 (P0-5): picking a hall type applies its segment defaults.
  // The hall-type default is a SUGGESTION, not a hand edit — it
  // uses the raw setter, so the link mode stays refillable by a
  // later type re-pick.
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
  // L-07: the client's own 30 s bound (same VISION_TIMEOUT_MS the
  // server enforces) — an aborted fetch shows the timeout copy and
  // the manual shape pick stays right there; the step never hangs.
  async function onReadPhoto() {
    if (!customPhoto || visionBusy) return;
    setVisionBusy(true);
    setVisionError(null);
    setError(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);
    try {
      const res = await fetch("/api/venues/vision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photo: customPhoto, description: description.trim() || undefined }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 503 && data.code === "NO_KEY") {
          setVisionError(dict.visionNoKey);
        } else if (data.code === "TIMEOUT") {
          setVisionError(dict.visionTimeout);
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
      // NIT-3: a vision layout is not spec-generated — the previous
      // draw's fix offer no longer describes the map on screen.
      setDanceFloorFix(null);
      setSpecError(false);
      // L-07: NO auto-advance to review. The describe step now shows
      // the result phase ("8 long tables · 64 seats — review below")
      // and the host taps "Check the map" when ready — the panel
      // never advances a phase the server has not confirmed, and the
      // host is never yanked away from the description mid-edit.
    } catch (err) {
      // L-07: our own abort is a timeout, not a generic failure —
      // the host gets the timeout copy and the manual pick.
      if (err instanceof Error && err.name === "AbortError") {
        setVisionError(dict.visionTimeout);
      } else {
        setVisionError(dict.visionUnavailable);
      }
    } finally {
      window.clearTimeout(timeoutId);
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
  // NIT-3 (§2c): the generator's one-tap dance-floor remedy (null
  // when the floor fits or was never asked for). Set ONLY by
  // drawHall, from the layout on screen — a vision layout or a
  // hand-edited map is not spec-generated, so those paths clear it.
  const [danceFloorFix, setDanceFloorFix] = useState<GeneratedLayout["danceFloorFix"]>(null);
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
      setDanceFloorFix(made.danceFloorFix ?? null);
      setSpecError(false);
      return true;
    } catch (err) {
      setSpecError(true);
      // v2.5 (A1): the generator throws the SPECIFIC reason — show
      // it, never the generic "couldn't draw that hall". The one
      // internal failure ("This hall does not fit — …") is a
      // generator bug, not a user error, so it keeps the generic
      // message instead of leaking an internal detail.
      // v2.24 (F34): the notice is stored in RAW English
      // (DRAW_FAILED_NOTICE_EN) and translated AT RENDER by the sites
      // that show it (StepReview / EventDetails / StepDescribe).
      // Translating here froze the language: a host who drew a
      // failing hall in English and then switched to Arabic kept the
      // English notice on screen, because the stored strings never
      // re-translated. The render sites translate through
      // translateKnownMessage, whose table covers the title, the
      // generic why, the action and every refusal reason.
      const thrown = err instanceof Error ? err.message : "";
      const reason = thrown.startsWith("This hall does not fit")
        ? DRAW_FAILED_NOTICE_EN.why
        : thrown
          ? thrown
          : DRAW_FAILED_NOTICE_EN.why;
      setError({
        title: DRAW_FAILED_NOTICE_EN.title,
        reason,
        action: DRAW_FAILED_NOTICE_EN.next,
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

  // NIT-3 (§2c): apply the generator's dance-floor fix as one tap,
  // through the same gate every spec change uses (changeSpec →
  // drawHall → validateCustomLayout), so the re-laid hall is always
  // a hall the gate accepts. The fix's roundTables is the RESULTING
  // grid count:
  //   - reserve-centre-clearing: keep the described count and let
  //     the generator clear the middle column itself — setting the
  //     reduced count AND the clearing would clear twice.
  //   - reduce-round-to-8: the spec field IS roundTables, so the fix
  //     applies verbatim; a mixed hall (squares/ovals on top)
  //     re-lays and the suggestion recomputes from the new layout
  //     instead of promising a floor it cannot deliver.
  // After applying, drawHall recomputes the fix from the new layout:
  // it is null when the floor fits, so the suggestion disappears.
  function applyDanceFloorFix() {
    if (!danceFloorFix) return;
    if (danceFloorFix.action === "reserve-centre-clearing") {
      changeSpec({ danceFloorClearing: true });
    } else {
      changeSpec({ roundTables: danceFloorFix.roundTables });
    }
  }

  // A hand-edited map (CustomVenueEditor → onDone) is no longer the
  // generated one — the spec-level fix offer no longer describes it.
  function finishMapEdit(tables: TableSpec[]) {
    setCustomLayout(tables);
    setDanceFloorFix(null);
    setEditingMap(false);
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
    markTouched("hall");
    setNoHall(false);
    setCustomActive(true);
    setStep("describe");
  }

  function backToShape() {
    setStep(1);
  }

  function discardCustom() {
    markTouched("hall");
    setNoHall(false);
    setCustomActive(false);
    setCustomLayout(null);
    setDanceFloorFix(null);
    setParsed(null);
    setSpec(DEFAULT_HALL_SPEC);
    setStep(1);
  }

  /** "No hall" as a first-class Step-1 choice: invitations +
   * check-in only, no map, no seats. Stays on Step 1 — there is no
   * "look" to pick without a hall (StepLook renders its no-hall
   * note if reached). A later hall pick clears it. */
  function pickNoHall() {
    markTouched("hall");
    setNoHall(true);
    setCustomActive(false);
  }

  function validate(): boolean {
    const problem = validateInputs(
      { name, date, meals, customActive, customLayout, specError },
      dict,
    );
    if (!problem) return true;
    setError(problem);
    return false;
  }

  async function create() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    try {
      const body = buildCreateBody(
        {
          name,
          date,
          linkMode,
          pickMode,
          doorMode,
          meals,
          inviteText,
          aiApproved,
          customActive,
          customVenueName,
          customSeats,
          customLayout,
          customPhoto,
          customTheme,
          // v2.24: the spec rides along so the body carries the
          // venue's features (see buildCreateBody) — the live map
          // draws what the host approved, not the fallback.
          spec,
          venueId,
          signedIn,
          saveToAccount,
          lang,
          // Phase 3 (M2): the no-hall choice + the preset label ride
          // into the body — buildCreateBody sends neither venueId
          // nor customVenue when noHall, and always sends eventType.
          noHall,
          eventType,
          // Template library (Variant 2): a template applied
          // through the picker carries its settings — absent (no
          // template) means creation defaults, as before.
          ...(templateCarried
            ? {
                seatCap: templateCarried.seatCap,
                generalOpen: templateCarried.generalOpen,
                autoApproveClean: templateCarried.autoApproveClean,
                approvalExpectation: templateCarried.approvalExpectation,
                customQuestions: templateCarried.customQuestions,
                themeOverride: templateCarried.themeOverride,
                customFeatures: templateCarried.customFeatures,
                // Step 6 (D5): a seating-off template fill — the
                // server keeps the venue and fans out zero tables.
                seatingOff: templateCarried.seatingOff,
              }
            : {}),
        },
        dict,
      );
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
      // Scroll TWICE (v2.6 UI, hardened v2.23): once here, in this
      // tick, before React commits — scrolling before the commit
      // keeps scroll anchoring from restoring the form's scroll
      // position during the commit; and once in the layout effect
      // below, after the commit, so the host-link card lands at the
      // top of the viewport whatever the browser did in between.
      // WHY THE OVERRIDE: the page sets scroll-behavior: smooth, so
      // a plain scrollTo(0) ANIMATES — and behavior: "instant" is
      // not honoured by every Chromium (the harness measured the
      // card at y=-152.5 even with the double scroll: the commit
      // landed mid-animation, the browser clamped the in-flight
      // scroll to the new page's max, and the measurement raced
      // the animation). Setting the root's inline scroll-behavior
      // to "auto" beats the stylesheet in EVERY browser, so the
      // scroll below is instant by construction, not by option.
      // The layout effect restores the inline style after paint,
      // so later user scrolling stays smooth.
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, 0);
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

  // v2.6 (P0-1) + v2.23 + v2.27: the handover checklist renders at
  // the TOP of the page — scroll there once it exists, or the host
  // stays staring at the bottom of the long form where Create was.
  // useLayoutEffect, not useEffect: it must run BEFORE paint —
  // a post-paint effect leaves a window where the panel is
  // measured while the page is still scrolled to the old form.
  // v2.23: scroll the HOST-LINK CARD itself to the top of the
  // viewport (block: "start"), not the page to 0 — the card sits
  // ~250px down the panel (header + title above it), so page-to-0
  // left it at y=250.5. The card is the thing the host must save,
  // so it goes to y≈0.
  // v2.27: the pin must HOLD, not just land. Root cause (proven by
  // instrumented repro, 2026-12-05 — CI run #61 caught y=-122.5):
  // the click that creates the event first scrolls the "Create
  // event" button into view, and under `html { scroll-behavior:
  // smooth }` that scroll is a SMOOTH animation still in flight
  // when create() runs. The instant scrolls (scrollTo(0,0) in
  // create() + this effect) fight the compositor animation, and
  // ~150–225ms after the commit the animation's tail lands — one
  // compositor step that jumps the page to the animation's target
  // clamped to the new max scroll (scrollY 387, card y=-178.5),
  // where it STAYS. Disabling scroll anchoring did NOT stop it
  // (2/10 repro runs still failed); disabling smooth scrolling
  // before the click stopped it 10/10. So this effect now:
  //   1. pins the card instantly (the inline scroll-behavior
  //      "auto" from create() is still in place),
  //   2. re-pins on any scroll that moves the card out of
  //      [0, 200) — the tail's own scroll event triggers the
  //      correction within a frame,
  //   3. re-pins once more after 1000ms (backstop: covers a tail
  //      that fires without a scroll event, and slow CI),
  //   4. dies the moment the user interacts (pointerdown / wheel /
  //      touchstart / keydown) — their scroll wins — and after
  //      1000ms, when smooth scrolling is restored.
  // The v2.24 next-frame restore is gone: restoring smooth in the
  // first frame re-armed the very animation the pin fights.
  useLayoutEffect(() => {
    if (!created) return;
    pinCreatedHostLinkCard(document);
    const INTERACTION_EVENTS = [
      "pointerdown",
      "wheel",
      "touchstart",
      "keydown",
    ] as const;
    let timer: number | undefined;
    let tornDown = false;
    const teardown = () => {
      if (tornDown) return;
      tornDown = true;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll, true);
      for (const ev of INTERACTION_EVENTS) {
        window.removeEventListener(ev, teardown);
      }
      document.documentElement.style.scrollBehavior = "";
    };
    const onScroll = () => {
      if (!tornDown) pinCreatedHostLinkCard(document);
    };
    // User interaction ends the watchdog BEFORE the scroll it
    // causes: pointerdown / wheel / touchstart / keydown all fire
    // before the scroll they produce, so the host's own scroll is
    // never yanked back. The tail has no preceding interaction.
    for (const ev of INTERACTION_EVENTS) {
      window.addEventListener(ev, teardown, { passive: true });
    }
    window.addEventListener("scroll", onScroll, true);
    timer = window.setTimeout(() => {
      pinCreatedHostLinkCard(document);
      teardown();
    }, 1000);
    return teardown;
  }, [created]);

  // Handover navigation — the created panel calls these; the router
  // stays in the hook so the panel renders without next/navigation.
  function openGuests() {
    if (!created) return;
    router.push(`/events/${created.eventId}/guests?host=${created.hostSecret}`);
  }
  function openDashboard() {
    if (!created) return;
    router.push(`/events/${created.eventId}?host=${created.hostSecret}`);
  }

  const stepTitle = stepTitleFor(step, dict);
  const stepEyebrow = stepEyebrowFor(step, dict);

  // AI assistant manual path (D-EC1 §5.8): [Create it yourself]
  // publishes a one-shot prefill before navigating here. Applied
  // once, on mount, as host-typed values (top precedence): the
  // assistant's slots arrive as if the host typed them, so a later
  // type re-pick does not overwrite them. The guest estimate is
  // dropped — the form has no guest-count field (D-EC8). The slot
  // is consumed exactly once; a form that never mounts drops it.
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    if (prefillAppliedRef.current) return;
    const prefill = takeAiPanelPrefill();
    if (!prefill) return;
    prefillAppliedRef.current = true;
    if (prefill.name.trim()) setName(prefill.name.trim());
    if (prefill.date) setDate(prefill.date.slice(0, 16));
    if (prefill.noHall) {
      markTouched("hall");
      setNoHall(true);
    } else if (prefill.venueId) {
      const venue = venues.find((v) => v.id === prefill.venueId);
      if (venue) {
        markTouched("hall");
        setNoHall(false);
        setVenueId(venue.id);
      }
    }
    if (prefill.mealOptions) {
      setMealsTouched(
        prefill.mealOptions.map((en, i) => ({
          en,
          ar: prefill.mealOptionsAr?.[i] ?? "",
        })),
      );
    }
    if (prefill.linkMode) setLinkModeTouched(prefill.linkMode);
    if (prefill.doorMode) setDoorModeTouched(prefill.doorMode);
    if (
      prefill.eventType &&
      (EVENT_TYPE_KEYS as string[]).includes(prefill.eventType)
    ) {
      setEventType(prefill.eventType as EventTypeKey);
    }
  }, [venues]);

  // AI assistant (Direction 3, shell): the panel drafts against the
  // form's live preview facts (name / date / venue / meals), and an
  // approved invitation / thank-you draft lands in the invite field
  // — the normal create flow carries it, with aiApproved for the
  // audit row. A reminder has no field here; the panel's composer
  // handles it after the event exists.
  useEffect(() => {
    publishAiPanelPreviewFacts({
      name,
      date,
      venueName: selected?.name ?? (customVenueName || null),
      mealOptions: meals.map((m) => m.en).filter(Boolean),
    });
  }, [name, date, selected, customVenueName, meals]);

  useEffect(() => {
    const unregisterApprove = registerAiPanelApproveHandler((kind, text) => {
      if (kind !== "invitation" && kind !== "thank-you") return false;
      setInviteText(text);
      setAiApproved(true);
      return true;
    });
    const unregisterView = registerAiPanelViewHandler((kind) => {
      if (kind !== "invitation" && kind !== "thank-you") return false;
      const el = document.querySelector<HTMLElement>("#new-invite");
      if (!el) return false;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.querySelector<HTMLInputElement>("input, textarea")?.focus({ preventScroll: true });
      return true;
    });
    return () => {
      unregisterApprove();
      unregisterView();
    };
  }, []);

  return {
    dict,
    lang,
    venues,
    dark,
    previewTheme,
    step,
    setStep,
    stepTitle,
    stepEyebrow,
    venueId,
    selected,
    shape,
    roundDefault,
    hallTypeVenues,
    orderedVenues,
    themeLine,
    pickVenue,
    pickHall,
    name,
    setName,
    date,
    setDate,
    meals,
    // Phase 3 (M2): the meals setter marks "meals" touched, so a
    // later type re-pick keeps the host's hand-edited menu (even an
    // emptied one). Same for the three mode setters below.
    setMeals: setMealsTouched,
    inviteText,
    setInviteText,
    aiApproved,
    setAiApproved,
    linkMode,
    setLinkMode: setLinkModeTouched,
    pickMode,
    setPickMode: setPickModeTouched,
    doorMode,
    setDoorMode: setDoorModeTouched,
    // Phase 3 (M2): the preset picker + the no-hall choice.
    eventType,
    pickEventType,
    noHall,
    pickNoHall,
    photo,
    uploading,
    fileRef,
    onPhoto,
    removePhoto,
    customActive,
    description,
    setDescription,
    customVenueName,
    setCustomVenueName,
    customPhoto,
    setCustomPhoto,
    customFileRef,
    onCustomPhoto,
    parsed,
    setParsed,
    spec,
    customLayout,
    setCustomLayout,
    customNotes,
    danceFloorFix,
    applyDanceFloorFix,
    finishMapEdit,
    specError,
    editingMap,
    setEditingMap,
    customTheme,
    setCustomTheme,
    customPreview,
    customSeats,
    startCustom,
    backToShape,
    discardCustom,
    onDrawMyHall,
    changeSpec,
    vision,
    visionBusy,
    visionError,
    onReadPhoto,
    saving,
    error,
    setError,
    create,
    created,
    deputyName,
    setDeputyName,
    deputyLink,
    deputyBusy,
    deputyError,
    nameDeputy,
    openGuests,
    openDashboard,
    signedIn,
    saveToAccount,
    setSaveToAccount,
    templateId,
    // Step 9 (item 8): the seating-off flag a template fill carried
    // — StepLook/StepReview hide the table map when it is set (the
    // event is born with zero tables, so a map of tables is a lie).
    seatingOff: templateCarried?.seatingOff === true,
    applyTemplate,
    clearTemplate,
  };
}
