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
 * change. The pure derivations live in lib/shared/new-event-presets.ts + new-event-derived.ts.
 *
 * Row 5, slice 5G: split by concern in place (D-5-1/D-5-11) —
 * hall/template/photo/create/handover action factories, form
 * helpers, and AI-bridge bodies beside this file. All state and
 * hook order stay in this hook; the public API is unchanged
 * (CreatedEvent / isHtmlDark / pinCreatedHostLinkCard re-exported).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { publishAiPanelPreviewFacts } from "@/lib/ai-panel-bridge";
import { DEFAULT_HALL_SPEC, type HallSpec, type ParsedVenueDescription } from "@/lib/shared/venue-parsing";
import { layoutTablesToPreview, OFFERED_HALL_TYPES, type GeneratedLayout } from "@/lib/shared/layout-generation";
import { toDarkTheme, type Venue, type VenueTheme } from "@/lib/types";
import type { TableSpec } from "@/lib/types";
import {
  applyEventTypePreset,
  orderedVenues as orderVenues,
  orderHallTypeVenues,
  resolveCreationDefaults,
  stepEyebrowFor,
  stepTitleFor,
  themeLineFor,
  type EventTypeKey,
  type MealDraft,
  type NewEventError,
  type NewEventStep,
  type OrganizerEventDefaults,
} from "@/lib/shared/new-event-presets";
import { creationDesignId, occasionDefaults } from "@/lib/shared/occasion-defaults";
import type { WeddingDesignId } from "@/lib/shared/wedding-design";
import type {
  TemplateFormFill,
  VisionState,
} from "@/lib/shared/new-event-derived";
import {
  pinCreatedHostLinkCard,
  useHtmlDark,
  type CreatedEvent,
} from "./new-event-form-helpers";
import { createNewEventHallActions } from "./new-event-hall-actions";
import { createNewEventTemplateActions } from "./new-event-template-actions";
import { createNewEventPhotoActions } from "./new-event-photo-actions";
import { createNewEventCreateActions } from "./new-event-create-actions";
import { createNewEventHandoverActions } from "./new-event-handover-actions";
import { useNewEventDraft } from "./useNewEventDraft";
import {
  applyAiPrefill,
  registerAiInviteHandlers,
} from "./new-event-ai-bridge";

export type { CreatedEvent } from "./new-event-form-helpers";
export {
  isHtmlDark,
  pinCreatedHostLinkCard,
} from "./new-event-form-helpers";

export type NewEventFormState = ReturnType<typeof useNewEventForm>;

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
  // two-meal default (see shared/new-event-presets).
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
  // Design at creation (market gaps): the catalogue design for
  // wedding/occasion types, chosen where the event is born — not
  // only later in Settings. null = untouched: the occasion's
  // persona-true suggestion shows selected and follows a type
  // re-pick. A hand tap is never overridden by a type switch
  // (creationDesignId), and non-occasion types carry no design.
  const [handDesignId, setHandDesignId] = useState<WeddingDesignId | null>(null);
  const designId = creationDesignId(handDesignId, eventType);
  const designSuggestedId = occasionDefaults(eventType)?.designId ?? null;
  function setDesignId(id: WeddingDesignId) {
    markTouched("design");
    setHandDesignId(id);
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
  // Persona-true combinations (Shady 2026-12-14): seating is its
  // own dial, choosable in setup — hall view only (guests see the
  // hall + 3D, pick nothing) vs guests pick their seats. A template
  // fill seeds it; the seating chip flips it; create carries it.
  const [seatingOff, setSeatingOff] = useState(false);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templateCarried, setTemplateCarried] = useState<TemplateFormFill["carried"] | null>(null);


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
  const themeLine = (venue: Venue) => themeLineFor(venue, dict, lang);

  // --- Custom venue draft (v2.3) ------------------------------------
  // Picking a built-in shape discards it with no warning — never
  // saved to the server. Step 1 keeps it (no re-typing); leaving
  // the page keeps it too now, in the on-device draft.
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
  const defaultCustomTheme: VenueTheme = roundDefault?.theme ?? {
    bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F",
    gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D" };
  const [customTheme, setCustomTheme] = useState(defaultCustomTheme);
  const customFileRef = useRef<HTMLInputElement>(null);
  const customPreview = customLayout ? layoutTablesToPreview(customLayout) : [];
  const customSeats = customLayout ? customLayout.reduce((n, t) => n + t.seats, 0) : 0;

  const {
    pickVenue,
    pickHall,
    startCustom,
    backToShape,
    discardCustom,
    pickNoHall,
    onDrawMyHall,
    changeSpec,
    applyDanceFloorFix,
    finishMapEdit,
  } = createNewEventHallActions({
    dict, markTouched, setNoHall, setVenueId, setPhoto, setLinkMode,
    setStep, description, setParsed, spec, setSpec, setCustomLayout,
    setCustomNotes, danceFloorFix, setDanceFloorFix, setSpecError,
    setError, setEditingMap, setCustomActive,
  });
  const { applyTemplate, clearTemplate } = createNewEventTemplateActions({
    venues, markTouched, setMealsTouched, setInviteText,
    setLinkModeTouched, setPickModeTouched, setDoorModeTouched,
    setEventType, setTemplateCarried, setTemplateId, setNoHall,
    setCustomActive, setCustomLayout, pickVenue, setCustomVenueName,
    setCustomTheme, setCustomPhoto, setParsed, setSpec, setSeatingOff,
  });
  const { onReadPhoto, onCustomPhoto, onPhoto, removePhoto } =
    createNewEventPhotoActions({
      dict, customPhoto, visionBusy, description, setVisionBusy,
      setVisionError, setError, setVision, setSpec, setParsed,
      setCustomLayout, setDanceFloorFix, setSpecError, setUploading,
      setCustomPhoto, selected, setPhoto,
    });
  const { create } = createNewEventCreateActions({
    dict, lang, name, date, meals, customActive, customLayout,
    specError, setError, setSaving, linkMode, pickMode, doorMode,
    inviteText, aiApproved, customVenueName, customSeats, customPhoto,
    customTheme, spec, venueId, signedIn, saveToAccount, noHall,
    eventType, templateCarried, setCreated, seatingOff, designId,
  });
  const { nameDeputy, openGuests, openDashboard } =
    createNewEventHandoverActions({
      dict, created, deputyName, deputyBusy, setDeputyBusy,
      setDeputyError, setDeputyLink, router,
    });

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


  const stepTitle = stepTitleFor(step, dict);
  const stepEyebrow = stepEyebrowFor(step, dict, customActive);

  const { draftRestored, discardDraft } = useNewEventDraft({
    venues, creationDefaults, defaultCustomTheme, created, name, date,
    eventType, venueId, noHall, meals, linkMode, pickMode, doorMode,
    seatingOff, handDesignId, inviteText, touched, customActive,
    description, customVenueName, customPhoto, parsed, spec,
    customLayout, customNotes, danceFloorFix, customTheme,
    setName, setDate, setEventType, setVenueId, setNoHall, setMeals,
    setLinkMode, setPickMode, setDoorMode, setSeatingOff,
    setHandDesignId, setInviteText, setTouched, setStep, setPhoto,
    setCustomActive, setDescription, setCustomVenueName, setCustomPhoto,
    setParsed, setSpec, setCustomLayout, setCustomNotes, setDanceFloorFix,
    setSpecError, setEditingMap, setCustomTheme });

  // AI assistant manual path (D-EC1 §5.8): [Create it yourself]
  // publishes a one-shot prefill before navigating here. Applied
  // once, on mount, as host-typed values (top precedence): the
  // assistant's slots arrive as if the host typed them, so a later
  // type re-pick does not overwrite them. The guest estimate is
  // dropped — the form has no guest-count field (D-EC8). The slot
  // is consumed exactly once; a form that never mounts drops it.
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    applyAiPrefill({
      prefillAppliedRef, venues, markTouched, setName, setDate,
      setNoHall, setVenueId, setMealsTouched, setLinkModeTouched,
      setDoorModeTouched, setEventType,
    });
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

  useEffect(
    () => registerAiInviteHandlers(setInviteText, setAiApproved),
    [],
  );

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
    // Design at creation: effective design (null off-occasion),
    // the suggestion for the badge, and the hand-pick setter.
    designId,
    designSuggestedId,
    setDesignId,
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
    // Step 9 (item 8) + persona-true setup: seating-off (template
    // fill or the host's seating chip) — StepLook/StepReview hide
    // the pickable table map when it is set (the event is born with
    // zero tables; guests get the hall view, not a seat map).
    seatingOff,
    setSeatingOff: (v: boolean) => {
      markTouched("seating");
      setSeatingOff(v);
    },
    applyTemplate,
    clearTemplate,
    draftRestored,
    discardDraft,
  };
}
