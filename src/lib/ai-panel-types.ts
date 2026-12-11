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
 * The kind/tone unions are duplicated from `src/features/ai/`
 * (Stage 1 precedent — the boundary forbids importing them across
 * features). The server is the authority on the values; the client
 * only ever sends values the server's zod schema accepts.
 */
export type AiPanelKind = "invitation" | "reminder" | "thank-you" | "note";
export type AiPanelTone = "warm" | "formal" | "joyful";
export type AiPageKind = "home" | "dashboard" | "new" | "settings" | "guests" | "duplicate";

export interface AiPanelEventRef {
  id: string;
  name: string;
  date: string;
}

export interface AiPanelContext {
  visible: boolean;
  scopeKind?: "event" | "demo" | "account";
  eventName?: string;
  eventDate?: string;
  callerRole?: "host";
  /** INVITED-people count (eventStats.pending) — the suggestion. */
  awaiting?: number;
  daysToGo?: number | null;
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
  | "pickEvent";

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
  landed: "invite" | "reminder" | "thankYou" | "note" | null;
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
