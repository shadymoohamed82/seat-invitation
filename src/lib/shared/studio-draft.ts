/**
 * Studio draft — pure core of the invitation Studio
 * (2026-12-17, Global Vision S2: Self-Service Invitation Studio).
 *
 * Research (study, never copy): Arabic specialists and Paperless
 * Post prove a working guest preview before signup; Canva-style
 * structured sections beat a free canvas for invitations. Waheed
 * visible: emotion first (names lead the preview), choice diet
 * (four launch occasions, four designs), one distinct element
 * (the guest phone), one next step per stage, calm real imagery
 * (the host's own photo, never generated).
 *
 * Persona-true defaults: confirmation-only — one link for
 * everyone, instant reply, name-list door, no hall, no QR forced.
 * Hall/seating/meals/QR stay independent opt-ins in the full
 * creation flow; the Studio never invents a parallel backend.
 *
 * Explore-before-signup law: the draft lives ONLY on this device
 * (localStorage). No anonymous server row, no claim token, no
 * secret-link authority. After signup the draft is claimed
 * through the same creation path every event uses
 * (buildCreateBody → POST /api/events, saveToAccount), then the
 * existing invitation film document carries photo/place/sections
 * (PUT wedding-film, manage-gated). Sharing is manual — a
 * WhatsApp link the host taps, never an automatic send.
 */
import type { Dict, Lang } from "@/lib/i18n-client";
import { buildCreateBody } from "./new-event-derived";
import { fitDraftPhoto, NEW_EVENT_DRAFT_MAX_AGE_MS } from "./new-event-draft";
import { signInHref } from "./self-serve-journey";
import { DEFAULT_EVENT_THEME, type Event } from "@/lib/types";
import {
  emptyWeddingFilm,
  isEditorSectionId,
  type EditorSectionId,
  type WeddingFilm,
} from "./wedding-film";
import { isWeddingDesignId, type WeddingDesignId } from "./wedding-design";
import { DESIGN_PATTERNS } from "../agent-design";

export const STUDIO_DRAFT_KEY = "seat:studio-draft:v1";

/** Launch occasions only (Shady 2026-12-17): wedding,
 *  engagement, birthday, graduation. Christmas is a seasonal
 *  design edition, never a fifth occasion here. */
export type StudioOccasion = "wedding" | "engagement" | "birthday" | "graduation";

export interface StudioOccasionDef {
  id: StudioOccasion;
  nameKey: "starterWeddingName" | "starterEngagementName" | "starterBirthdayName" | "starterGraduationName";
  descKey: "starterWeddingDesc" | "starterEngagementDesc" | "starterBirthdayDesc" | "starterGraduationDesc";
  sampleNameKey: "sampleNameWedding" | "sampleNameEngagement" | "sampleNameBirthday" | "sampleNameGraduation";
  /** Wedding catalogue suggestion — wedding only; other
   *  occasions default to their own world, designId null. */
  suggestedDesign: WeddingDesignId | null;
}

export const STUDIO_OCCASIONS: readonly StudioOccasionDef[] = [
  { id: "wedding", nameKey: "starterWeddingName", descKey: "starterWeddingDesc", sampleNameKey: "sampleNameWedding", suggestedDesign: "arch-ivory" },
  { id: "engagement", nameKey: "starterEngagementName", descKey: "starterEngagementDesc", sampleNameKey: "sampleNameEngagement", suggestedDesign: null },
  { id: "birthday", nameKey: "starterBirthdayName", descKey: "starterBirthdayDesc", sampleNameKey: "sampleNameBirthday", suggestedDesign: null },
  { id: "graduation", nameKey: "starterGraduationName", descKey: "starterGraduationDesc", sampleNameKey: "sampleNameGraduation", suggestedDesign: null },
];

export function isStudioOccasion(v: unknown): v is StudioOccasion {
  return STUDIO_OCCASIONS.some((o) => o.id === v);
}

export interface StudioProgramRow {
  time: string;
  label: string;
}

/** Persisted publish resume state: the occasion this draft
 *  already created and which save halves are confirmed on it.
 *  Present = return resumes the share/retry screen for THIS
 *  event, never the editable publish form (no duplicate). */
export interface StudioPublishState {
  eventId: string;
  filmSaved: boolean;
  designSaved: boolean;
  /** The created occasion's name/date/link as the server holds
   *  them, captured from the create response. Lets the resume
   *  screen name edited-after-create divergence even after a
   *  tab close, instead of silently dropping those edits. */
  createdName?: string;
  createdDate?: string;
  createdLinkMode?: "private" | "general";
}

export interface StudioDraft {
  savedAt: number;
  /** One draft = one occasion. Minted when the draft is born,
   *  kept across edits and occasion re-picks, sent as
   *  studioOperationId so a retry after a lost response replays
   *  the original occasion server-side (migration 054). Not a
   *  credential: the server scopes its hash to the account, so
   *  holding this id without the account session gains nothing.
   *  An explicit start-over (discard, or loading the example
   *  after a publish attempt) mints a fresh one. */
  draftId: string;
  /** True once a publish POST was attempted (persisted BEFORE
   *  the request): the occasion may already exist server-side
   *  even though this device never learned its id. */
  publishAttempted?: boolean;
  /** Set the moment the create POST returns; updated after
   *  each film/design half-save. Null/absent = not created yet
   *  (or the response was lost — publishAttempted + draftId
   *  still replay to the same occasion). */
  publish?: StudioPublishState | null;
  occasion: StudioOccasion;
  /** Wedding catalogue id — wedding only. Non-wedding drafts
   *  carry null untouched (their occasion world is the look);
   *  a confirmed look rides patternId, never a wedding id.
   *  A hand-touched wedding design may ride across a re-pick
   *  so switching back restores it, but it never dresses a
   *  non-wedding preview/film (studioFilm nulls it there). */
  designId: WeddingDesignId | null;
  /** Teddy direction confirmed in the Studio (S4): an allowlisted
   *  pattern id carried in the local draft only — the taste text
   *  itself is never stored. Becomes design version 1's pattern
   *  identity on publish; hand-picking a catalogue design clears
   *  it. Absent/null = catalogue design stands. */
  patternId?: string | null;
  /** Names exactly as guests read them (host-typed data). */
  name: string;
  /** datetime-local value, "" until chosen. */
  date: string;
  /** Place exactly as named on the map (host-typed). */
  place: string;
  inviteText: string;
  /** Opening photo data URL (downscaled on device), or null. */
  coverPhoto: string | null;
  program: StudioProgramRow[];
  hiddenSections: EditorSectionId[];
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
}

export function mintStudioDraftId(): string {
  return globalThis.crypto.randomUUID();
}

export function defaultStudioDraft(
  occasion: StudioOccasion,
  now: number,
): StudioDraft {
  const def = STUDIO_OCCASIONS.find((o) => o.id === occasion)!;
  return {
    savedAt: now,
    draftId: mintStudioDraftId(),
    publishAttempted: false,
    publish: null,
    occasion,
    designId: def.suggestedDesign,
    patternId: null,
    name: "",
    date: "",
    place: "",
    inviteText: "",
    coverPhoto: null,
    program: [],
    hiddenSections: [],
    linkMode: "general",
    pickMode: "instant",
  };
}

/** Worth keeping on this device: the host actually made it theirs. */
export function isMeaningfulStudioDraft(d: StudioDraft): boolean {
  return (
    // A created-but-unfinished publish must always restore into
    // its resume state, even if the editable fields were cleared.
    d.publish != null ||
    d.name.trim() !== "" ||
    d.date !== "" ||
    d.place.trim() !== "" ||
    d.inviteText.trim() !== "" ||
    d.coverPhoto !== null ||
    d.program.length > 0 ||
    (d.patternId != null && d.patternId !== "")
  );
}

type Obj = Record<string, unknown>;
const str = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.length <= max ? v : null;

/** Total validation: a clean draft or null, never half-applied.
 *  A non-launch occasion, a stale draft or a bad photo drops it. */
export function parseStudioDraft(
  raw: string | null,
  now: number,
): StudioDraft | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Obj;
  if (o.v !== 1 || !isStudioOccasion(o.occasion)) return null;
  if (typeof o.savedAt !== "number" || !Number.isFinite(o.savedAt)) return null;
  if (now - o.savedAt > NEW_EVENT_DRAFT_MAX_AGE_MS || o.savedAt > now) return null;
  const name = str(o.name, 120);
  const date = str(o.date, 40);
  const place = str(o.place, 200);
  const inviteText = str(o.inviteText, 4000);
  if (name === null || date === null || place === null || inviteText === null) {
    return null;
  }
  if (o.designId !== null && o.designId !== undefined && !isWeddingDesignId(o.designId)) return null;
  if (o.linkMode !== "private" && o.linkMode !== "general") return null;
  if (o.pickMode !== "instant" && o.pickMode !== "approval") return null;
  if (!Array.isArray(o.program) || o.program.length > 6) return null;
  const program: StudioProgramRow[] = [];
  for (const row of o.program) {
    if (!row || typeof row !== "object") return null;
    const time = str((row as Obj).time, 20);
    const label = str((row as Obj).label, 120);
    if (time === null || label === null) return null;
    program.push({ time, label });
  }
  if (!Array.isArray(o.hiddenSections) || o.hiddenSections.length > 9) return null;
  const hiddenSections = o.hiddenSections.filter(isEditorSectionId);
  if (hiddenSections.length !== o.hiddenSections.length) return null;
  const photo =
    o.coverPhoto === null ? null : str(o.coverPhoto, 900_000);
  if (o.coverPhoto !== null && photo === null) return null;
  const fitted = fitDraftPhoto(photo);
  if (fitted.photoOmitted) return null;
  // Unknown pattern ids drop to null, never half-applied: only
  // the allowlist may dress a draft (server re-validates anyway).
  const patternId = typeof o.patternId === "string"
    && DESIGN_PATTERNS.some((pattern) => pattern.id === o.patternId)
    ? o.patternId
    : null;
  // Draft identity (migration 054): a stored uuid stands; a
  // legacy v1 record without one mints on this first restore and
  // keeps it from then on (the persist effect re-saves it). A
  // legacy draft whose occasion was already created pre-fix can
  // still duplicate exactly once — unavoidable without server
  // state, bounded by the 14-day expiry above, named not hidden.
  const draftId = typeof o.draftId === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.draftId)
    ? o.draftId
    : mintStudioDraftId();
  // Publish resume state: absent/null = unpublished. A present
  // but malformed record drops the whole draft (total
  // validation, never half-applied) — guessing at a half-known
  // created event is how duplicates and wrong-event saves start.
  let publish: StudioPublishState | null = null;
  if (o.publish !== undefined && o.publish !== null) {
    if (!o.publish || typeof o.publish !== "object") return null;
    const p = o.publish as Obj;
    const eventId = str(p.eventId, 64);
    if (!eventId || typeof p.filmSaved !== "boolean"
      || typeof p.designSaved !== "boolean") return null;
    publish = { eventId, filmSaved: p.filmSaved, designSaved: p.designSaved };
    // Created snapshot: all three or none; a partial/malformed
    // snapshot drops only itself (resume still works, mismatch
    // naming just has nothing to compare against).
    const createdName = str(p.createdName, 120);
    const createdDate = str(p.createdDate, 40);
    if (createdName !== null && createdDate !== null
      && (p.createdLinkMode === "private" || p.createdLinkMode === "general")) {
      publish.createdName = createdName;
      publish.createdDate = createdDate;
      publish.createdLinkMode = p.createdLinkMode;
    }
  }
  const draft: StudioDraft = {
    savedAt: o.savedAt,
    draftId,
    publishAttempted: o.publishAttempted === true || publish !== null,
    publish,
    occasion: o.occasion,
    // Legacy non-wedding drafts carry the old wedding suggestion
    // (garden-dusk/quiet-line) with no confirmed pattern: that
    // was never a choice, so it restores as untouched null.
    designId: o.occasion !== "wedding" && !patternId ? null : (o.designId ?? null),
    patternId,
    name,
    date,
    place,
    inviteText,
    coverPhoto: fitted.customPhoto,
    program,
    hiddenSections,
    linkMode: o.linkMode,
    pickMode: o.pickMode,
  };
  return isMeaningfulStudioDraft(draft) ? draft : null;
}

export function serializeStudioDraft(d: StudioDraft): string {
  return JSON.stringify({ v: 1, ...d });
}

/** The existing invitation film document, filled from the draft.
 *  One engine: guests read exactly this through the ceremony
 *  feed; the Settings editor keeps editing the same document. */
export function studioFilm(d: StudioDraft): WeddingFilm {
  const film = emptyWeddingFilm();
  // The film guests read: a wedding catalogue id only ever
  // dresses a wedding. Non-wedding film designId is null;
  // a confirmed pattern carries that look's identity instead.
  film.designId = d.occasion === "wedding" ? d.designId : null;
  film.coverPhoto = d.coverPhoto
    ? { dataUrl: d.coverPhoto, captionEn: "", captionAr: "" }
    : null;
  film.mapQuery = d.place.trim();
  film.locationNoteEn = d.place.trim();
  film.locationNoteAr = d.place.trim();
  film.program = d.program
    .filter((r) => r.label.trim() !== "")
    .map((r) => ({ time: r.time, labelEn: r.label.trim(), labelAr: r.label.trim() }));
  film.hiddenSections = [...d.hiddenSections];
  film.showCountdown = !d.hiddenSections.includes("countdown");
  film.showMap = !d.hiddenSections.includes("location");
  return film;
}

/** The draft as the event guests will open — S-B one editor:
 *  the Studio preview feeds this to the REAL guest renderer
 *  (OccasionCeremony / wedding film), never a fake markup.
 *  Sample name/date stand in until the host types theirs; no
 *  server row exists for this id, nothing is sent anywhere. */
export function studioPreviewEvent(d: StudioDraft, sampleName: string): Event {
  const date = d.date
    ? new Date(d.date).toISOString()
    : new Date(Date.now() + 40 * 86_400_000).toISOString();
  return {
    id: "studio-preview",
    name: d.name.trim() || sampleName,
    date,
    venueId: null,
    eventType: d.occasion,
    linkMode: d.linkMode,
    generalOpen: d.linkMode === "general",
    seatCap: null,
    mealOptions: [],
    mealOptionsAr: [],
    inviteText: d.inviteText.trim() || null,
    themeOverride: null,
    customQuestions: [],
    doorPin: null,
    status: "active",
    createdAt: date,
    numbersDeadline: null,
    pickMode: d.pickMode,
    approvalExpectation: null,
    generalLinkOpens: 0,
    autoApproveClean: false,
    deadlineDisposition: "decline",
    doorMode: "name-list",
    walkinPolicy: "host-decides",
    hallSections: null,
    ownerAccountId: null,
  };
}

/** Claim path: signed out → sign in and return to the Studio
 *  (draft still local); signed in → create. Never a token. */
export function claimPlan(
  signedIn: boolean,
): { action: "create" } | { action: "signin"; href: string } {
  return signedIn
    ? { action: "create" }
    : { action: "signin", href: signInHref("/studio") };
}

/** The one creation body, account-claimed, confirmation-only
 *  defaults — identical path to the full creation flow. The
 *  draftId rides as studioOperationId: one draft, one occasion,
 *  however many times this body is POSTed (migration 054). */
export function studioCreateBody(
  d: StudioDraft,
  dict: Dict,
  lang: Lang,
): Record<string, unknown> {
  return { ...buildCreateBody(
    {
      name: d.name,
      date: d.date,
      linkMode: d.linkMode,
      pickMode: d.pickMode,
      doorMode: "name-list",
      meals: [],
      inviteText: d.inviteText,
      customActive: false,
      customVenueName: "",
      customSeats: 0,
      customLayout: null,
      customPhoto: null,
      customTheme: DEFAULT_EVENT_THEME,
      venueId: "",
      signedIn: true,
      saveToAccount: true,
      lang,
      noHall: true,
      eventType: d.occasion,
      designId: d.occasion === "wedding" ? d.designId : null,
    },
    dict,
  ), studioOperationId: d.draftId };
}

export type StudioPublishMismatchField = "name" | "date" | "linkMode";

/**
 * Edited-after-create honesty: the host edited the draft after a
 * create whose response was lost, so replay returns the ORIGINAL
 * occasion. Compare what the draft now says against what the
 * returned event holds and name every field that diverged — the
 * resume screen tells the host those edits were not applied
 * here and routes them to the occasion rooms, instead of
 * pretending the publish carried them.
 */
export function studioPublishMismatch(
  d: StudioDraft,
  event: { name: string; date: string; linkMode: string },
): StudioPublishMismatchField[] {
  const fields: StudioPublishMismatchField[] = [];
  if (d.name.trim() !== event.name.trim()) fields.push("name");
  const draftAt = new Date(d.date).getTime();
  const eventAt = new Date(event.date).getTime();
  if (d.date !== event.date
    && !(Number.isFinite(draftAt) && Number.isFinite(eventAt) && draftAt === eventAt)) {
    fields.push("date");
  }
  if (d.linkMode !== event.linkMode) fields.push("linkMode");
  return fields;
}

/** Manual share only: the host taps WhatsApp or copies the link.
 *  Nothing here sends anything. */
export function sharePlan(
  linkMode: StudioDraft["linkMode"],
  eventId: string,
  origin: string,
  messageTemplate: string,
): { guestLink: string; whatsappHref: string } | null {
  // Private per-guest: there is no general link to hand out —
  // each guest's own link is issued from the guests list.
  if (linkMode === "private") return null;
  const guestLink = `${origin}/invite/general/${encodeURIComponent(eventId)}`;
  const message = messageTemplate.replace("{link}", guestLink);
  return {
    guestLink,
    whatsappHref: `https://wa.me/?text=${encodeURIComponent(message)}`,
  };
}

/**
 * Shape S4 — re-picking the occasion world. A hand-touched look
 * (chosen design differs from the current occasion's suggestion,
 * or a confirmed teddy direction) survives; an untouched
 * suggestion follows the new world. Names, date, place, text,
 * photo, programme, sections, link and reply dials always stand —
 * a preset suggests, hand edits win (persona-true defaults).
 */
export function repickStudioOccasion(
  draft: StudioDraft,
  occasion: StudioOccasion,
): StudioDraft {
  const current = STUDIO_OCCASIONS.find((o) => o.id === draft.occasion)!;
  const next = STUDIO_OCCASIONS.find((o) => o.id === occasion)!;
  const handTouched =
    draft.designId !== current.suggestedDesign || draft.patternId != null;
  return handTouched
    ? { ...draft, occasion }
    : { ...draft, occasion, designId: next.suggestedDesign, patternId: null };
}

/**
 * Shape S4 — three design directions, not a wall (plan §5.3):
 * the occasion's suggested look first, then the other two house
 * directions, each shown with the host's own names. The Winter
 * Arch seasonal edition stays one deliberate tap behind
 * "more looks" — an edition of the identity, never a fourth
 * direction competing in the first view.
 */
export function studioDirectionIds(
  occasion: StudioOccasion,
): WeddingDesignId[] {
  const suggested = STUDIO_OCCASIONS.find((o) => o.id === occasion)!
    .suggestedDesign;
  const house: WeddingDesignId[] = ["arch-ivory", "garden-dusk", "quiet-line"];
  // Non-wedding worlds have no wedding directions to show.
  return suggested
    ? [suggested, ...house.filter((id) => id !== suggested)]
    : [];
}

export interface StudioDefaultChip {
  id: "hall" | "meals" | "door" | "link" | "reply";
  labelKey:
    | "chipHallNone"
    | "eventTypeSummaryNoMeals"
    | "chipConfirmationOnly"
    | "chipLinksGeneral"
    | "chipLinksPrivate"
    | "studioChipReplyInstant"
    | "studioChipReplyApproval";
  /** The one dial this chip flips; null = truth stated, changed
   *  later in Settings (hall/meals/door are opt-ins there). */
  flips: "linkMode" | "pickMode" | null;
}

/**
 * Shape S4 — chips are the defaults truth (persona-true
 * defaults): derived from the same draft studioCreateBody
 * ships — no hall, no meals, guests simply confirm, and the
 * link/reply dials exactly as chosen. No silent defaults.
 */
export function studioDefaultChips(draft: StudioDraft): StudioDefaultChip[] {
  return [
    { id: "hall", labelKey: "chipHallNone", flips: null },
    { id: "meals", labelKey: "eventTypeSummaryNoMeals", flips: null },
    { id: "door", labelKey: "chipConfirmationOnly", flips: null },
    {
      id: "link",
      labelKey: draft.linkMode === "general"
        ? "chipLinksGeneral"
        : "chipLinksPrivate",
      flips: "linkMode",
    },
    {
      id: "reply",
      labelKey: draft.pickMode === "instant"
        ? "studioChipReplyInstant"
        : "studioChipReplyApproval",
      flips: "pickMode",
    },
  ];
}
