/**
 * Assistant panel — shared types (src/lib, not the feature).
 *
 * These contracts live here, not in `src/features/ai-assistant/`,
 * because the feature-boundary checker (R2/R6) forbids feature
 * leaves importing each other: only the feature's own `index.ts`
 * may import its leaves, and no value cycle may exist inside
 * `src/features/`. The provider, panel, registration, draft card
 * and composer all need the same types, so — per the audit
 * precedent in docs/feature-boundary-audit.md (cycles are broken
 * by moving shared helpers/types to shared code) — the types live
 * in shared code and every leaf imports them from here. The
 * feature's public `index.ts` re-exports them.
 *
 * The kind/tone unions alias the shared vocabulary in
 * `@/lib/ai-types` (row 7 / D-FB3 — one source; the old duplicated
 * unions are deleted). Type-only import, erased at compile time.
 */
import type { AiKind, AiTone } from "./ai-types";

export type AiPanelKind = AiKind;
export type AiPanelTone = AiTone;
export type AiPageKind = "home" | "dashboard" | "new" | "studio" | "settings" | "guests" | "duplicate";

export interface AiPanelEventRef {
  id: string;
  name: string;
  date: string;
}

/** The exact capability set the icon/panel may promise (W2-10).
 * Server-decided: demo = writing only; deputy/anonymous = none. */
export interface AiPanelCapabilities {
  writing: boolean;
  /** Organizer data-query (Stage 3) — host event + account scopes;
   * false on demo/deputy/anonymous (icon honesty). */
  query: boolean;
  create: boolean;
  /** Night-producer cards exist for this scope (host event only). */
  producer: boolean;
  /** Teddy design taste (S4): host launch-4 event or signed-in
   *  Studio draft; never demo/deputy/anonymous. */
  design: boolean;
}

/** Teddy taste leaf contract (S4): injected by the feature index
 *  like the draft/proposal cards (boundary law). The leaf owns the
 *  describe -> 3 directions -> confirm -> apply flow; the panel
 *  only opens/closes it. */
export interface AiDesignTasteProps {
  /** Editor context: the event whose design is being directed. */
  eventId: string | null;
  eventName: string;
  eventDate: string;
  /** Studio context: draft facts published through the bridge. */
  studio: boolean;
  onClose: () => void;
}

export interface AiPanelContext {
  visible: boolean;
  scopeKind?: "event" | "demo" | "account";
  /** Scope echo: the shell refuses a context for another event. */
  eventId?: string | null;
  capabilities?: AiPanelCapabilities;
  eventName?: string;
  eventDate?: string;
  callerRole?: "host";
  /** INVITED-people count (eventStats.pending) — the suggestion. */
  awaiting?: number;
  daysToGo?: number | null;
  /** Producer cards worth a verb right now — drives the robot dot. */
  producerNeeds?: number;
  isDemo?: boolean;
}

export interface AiPanelRegistration {
  pageKind: AiPageKind;
  eventId?: string | null;
  /** /home only: the host's events, for the pickEvent cards. */
  events?: AiPanelEventRef[];
  /** True when the page has a fixed bottom bar (icon offset rule). */
  hasBottomBar?: boolean;
}

export type AiExchangeStatus =
  | "streaming"
  | "done"
  | "stopped"
  | "partial"
  | "refusal"
  | "error"
  | "notYet"
  | "pickEvent"
  | "created";

// ---------------------------------------------------------------------------
// Event creation (Direction 3, D-EC1–D-EC16). Client mirrors of
// src/features/ai/create.ts — the server is the authority; these
// types are duplicated here per the Stage 1 precedent (shared code
// never imports a feature).
// ---------------------------------------------------------------------------

export type AiCreateEventType =
  | "annual-dinner"
  | "wedding"
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower"
  | "standing-reception"
  | "conference"
  | "open-house"
  | "custom";
export type AiCreateMeals = "two" | "one" | "none";

/** Accumulated slots, client-kept in-session (D-AI4), sent with
 * every creation message as the prior. `undefined` = never given;
 * `venueId: null` = explicitly no hall. */
export interface AiCreateSlots {
  name?: string;
  nameAssumed?: boolean;
  /** ISO day, "2027-03-20". */
  date?: string;
  /** "HH:mm", 24 h. */
  time?: string;
  timeAssumed?: boolean;
  venueId?: string | null;
  venueAssumed?: boolean;
  guestCount?: number;
  /** False = "~150" estimate; true = the host typed an exact number. */
  countExact?: boolean;
  meals?: AiCreateMeals;
  mealNames?: string[];
  mealNamesAr?: string[];
  mealsAssumed?: boolean;
  linkMode?: "private" | "general";
  doorMode?: "qr" | "name-list";
  eventType?: AiCreateEventType;
  typeAssumed?: boolean;
  templateId?: string;
  templateName?: string;
  foodAsked?: boolean;
  seatingOff?: boolean;
}

/** A tappable answer under a creation question. The value is a
 * slot assignment the server applies deterministically — a chip
 * tap never calls the model. */
export interface AiCreateChip {
  label: string;
  value: { slot: string; value: string | number | null };
}

/** The canonical proposal: complete, validated, ready for the one
 * gold tap. `date` is the full ISO datetime (day + time). */
export interface AiCreateProposal {
  name: string;
  nameAssumed: boolean;
  date: string;
  timeAssumed: boolean;
  venueId: string | null;
  venueName: string | null;
  venueAssumed: boolean;
  seating: "round" | "standing" | null;
  guestCount: number;
  countExact: boolean;
  meals: AiCreateMeals;
  mealNames: string[];
  mealNamesAr: string[];
  mealsAssumed: boolean;
  linkMode: "private" | "general";
  doorMode: "qr" | "name-list";
  eventType: AiCreateEventType;
  typeAssumed: boolean;
  templateId: string | null;
  seatingOff: boolean;
  idempotencyKey: string;
}

/** Running-summary display strings ("—" for unset). */
export interface AiCreateSummary {
  event: string;
  when: string;
  where: string;
  guests: string;
  meals: string;
}

/** The created event, once the confirm succeeds — date/time/place
 * copied from the created record, never from the proposal text. */
export interface AiCreateCreatedEvent {
  id: string;
  name: string;
  date: string;
  time: string;
  place: string | null;
}

/** Props of the proposal card (proposal §4.6). The panel receives
 * the card component injected from the feature index (D-B7), so
 * the contract lives here rather than in the card file. The card
 * owns its row-edit state and reports the edited proposal on
 * Confirm / Not yet / manual path — the provider never edits rows
 * itself. */
export interface AiProposalCardProps {
  /** The validated proposal — null while streaming (the skeleton
   * renders from `partial` instead). */
  proposal: AiCreateProposal | null;
  /** Rows still landing (skeleton for the rest) — set while streaming. */
  partial?: Partial<AiCreateProposal> | null;
  streaming: boolean;
  /** The confirm request is running. */
  creating: boolean;
  /** The confirm failed (card stays, values intact). */
  createError?: string | null;
  /** Consecutive confirm failures (Try again once, then manual path). */
  createFailures?: number;
  /** Built-in halls for the Place row editor (server list, public names).
   * `seating` is the hall's shape, so the display-only Seating row
   * follows a hall change without a round-trip. */
  venues: { id: string; name: string; seating: "round" | "standing" }[];
  eventName: string;
  onConfirm: (proposal: AiCreateProposal) => void;
  /** Null while streaming (no complete proposal yet — the prior
   * slots are kept server-side by the provider). */
  onNotYet: (proposal: AiCreateProposal | null) => void;
  onStartOver: () => void;
  onCreateManually: (proposal: AiCreateProposal) => void;
  onRetryCreate: () => void;
}

export interface AiDraftVariant {
  n: number;
  text: string;
}

export interface AiDraftCardData {
  kind: AiPanelKind;
  /** Current text (validated, or host-edited). */
  text: string;
  /** True once the host has typed in the card — his words are the truth. */
  edited: boolean;
  /** True once the stream finished with validated:true. */
  validated: boolean;
  /** Kept partial (stopped / errored stream) — dimmed, labelled. */
  partial: boolean;
  tone: AiPanelTone;
  variants: AiDraftVariant[];
  variantLimitShown: boolean;
  landed: "invite" | "reminder" | "thankYou" | "note" | "story" | "programme" | null;
  dismissed: boolean;
}

export interface AiExchange {
  id: string;
  question: string;
  kind: AiPanelKind | null;
  status: AiExchangeStatus;
  /** Streamed / answer text (provisional until validated). */
  text: string;
  validated: boolean;
  draft: AiDraftCardData | null;
  refusalCode?: string | null;
  refusalAnswer?: string | null;
  /** Client-side error code (the server's frames carry R-MODEL /
   * TIMEOUT / R-QUOTA / BUSY; the HTTP statuses add NO_KEY (503),
   * SESSION (403 — the session expired mid-visit), OFFLINE (the
   * fetch itself failed with no connection). The panel renders one
   * fallback screen per code (AR-COPY §9). */
  errorCode?: "R-MODEL" | "TIMEOUT" | "R-QUOTA" | "BUSY" | "NO_KEY" | "SESSION" | "OFFLINE" | null;
  errorAnswer?: string | null;
  retryable: boolean;
  /** Consecutive transient failures on this question (Try again is
   * offered once per failure; the second shows the manual path). */
  failures: number;
  degraded?: boolean;
  streamStartedAt: number | null;
  /** Shorter/Longer in flight — the waiting line names it. The
   * tone variation's line comes from the draft's tone instead. */
  waitingHint?: "shorter" | "longer" | null;
  // -- Creation flow (exchange belongs to event creation when
  // `creating` is true; the slots live on the exchange so a scope
  // change / list clear drops them with the session, D-AI4). --
  creating?: boolean;
  /** Accumulated slots (the prior for the next message). */
  createSlots?: AiCreateSlots | null;
  /** The validated proposal card (complete) — Confirm renders
   * only when status is "done" and this is set. */
  proposal?: AiCreateProposal | null;
  /** Rows landed so far while streaming (skeleton for the rest). */
  proposalPartial?: Partial<AiCreateProposal> | null;
  /** The last question asked (restored on Discard of a partial). */
  createQuestion?: { text: string; slot: string } | null;
  /** Tappable answers for the last question. */
  createChips?: AiCreateChip[] | null;
  /** Running summary, display strings. */
  createSummary?: AiCreateSummary | null;
  /** Built-in halls for the Place row editor. */
  createVenues?: { id: string; name: string; seating: "round" | "standing" }[] | null;
  /** The created event, once the confirm succeeds. */
  createdEvent?: AiCreateCreatedEvent | null;
  /** Success card dismissed → the collapsed "— created." line. */
  createdDismissed?: boolean;
  /** Consecutive confirm-request failures. */
  createFailures?: number;
  /** The confirm request is running (the card's gold button shows
   * the creating line; the exchange is not streaming). */
  confirming?: boolean;
  /** The confirm failure's plain reason (card stays, values intact). */
  createError?: string | null;
}

export type AiListNoticeKind = "movedTo" | "scopeChanged" | "historyLimit";

export interface AiListNotice {
  id: string;
  kind: AiListNoticeKind;
  page?: string;
  event?: string;
}

export type AiListItem =
  | { type: "exchange"; exchange: AiExchange }
  | { type: "notice"; notice: AiListNotice };

/** Draft-card controls (proposal §9.2): the body carries an
 * optional `variation` object — draft parameters only, never
 * capability/scope (D-B1). */
export interface AiPanelVariation {
  kind?: AiPanelKind;
  tone?: AiPanelTone;
  lengthHint?: "shorter" | "longer";
  regenerate?: boolean;
  continueFrom?: string;
  extraLine?: string;
}

/** Icon states (GLYPH.md): resting / open / loading (arc) / error
 * (dashed ring). Offline is a separate dim, not a state. */
export type AiIconState = "resting" | "open" | "loading" | "error";

/** Props of the draft card (proposal §4.6). The panel receives
 * the card component injected from the feature index (D-B7), so
 * the contract lives here rather than in the card file. */
export interface AiDraftCardProps {
  draft: AiDraftCardData;
  eventName: string;
  streaming: boolean;
  onEdit: (text: string) => void;
  onTone: (tone: AiPanelTone) => void;
  onShorterLonger: (hint: "shorter" | "longer") => void;
  onTryAnother: () => void;
  onApprove: () => void;
  onDismiss: () => void;
  onStartOver: () => void;
  onRestoreVariant: (n: number) => void;
  onCopyNote: () => void;
  onView: () => void;
}

/** Props of the per-guest reminder composer (proposal §4.6). */
export interface AiReminderComposerProps {
  eventId: string;
  draftText: string;
  onClose: () => void;
}
