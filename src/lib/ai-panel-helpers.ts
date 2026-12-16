/**
 * Assistant panel — pure helpers + shared hook deps
 * (feature-boundaries row 7). Extracted verbatim from the provider
 * leaf: ids, the empty draft, the bare-affirmation guard (a chat
 * "yes" never creates, D-EC2), proposal→slots, and the kind guess
 * for the partial-card fallback. No state, no effects.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import type {
  AiCreateProposal,
  AiCreateSlots,
  AiDraftCardData,
  AiExchange,
  AiListItem,
  AiListNotice,
  AiPageKind,
  AiPanelContext,
  AiPanelKind,
  AiPanelRegistration,
  AiPanelTone,
  AiPanelVariation,
} from "@/lib/ai-panel-types";

export const MAX_EXCHANGES = 20;
export const CLIENT_WATCHDOG_MS = 35_000;
export const VISIBILITY_STALL_MS = 15_000;
export const SUGGESTION_DOT_MS = 30_000;

let exchangeCounter = 0;
let noticeCounter = 0;

export function newExchangeId(): string {
  exchangeCounter += 1;
  return `ex-${Date.now().toString(36)}-${exchangeCounter}`;
}
export function newNoticeId(): string {
  noticeCounter += 1;
  return `nt-${Date.now().toString(36)}-${noticeCounter}`;
}

export function emptyDraft(kind: AiPanelKind, tone: AiPanelTone): AiDraftCardData {
  return {
    kind,
    text: "",
    edited: false,
    validated: false,
    partial: false,
    tone,
    variants: [],
    variantLimitShown: false,
    landed: null,
    dismissed: false,
  };
}

// -- Event creation (D-EC1–D-EC16, client mirrors of
// src/features/ai/create.ts — the server is the authority). ----

/** A bare "yes" / "ok" / "أيوه" — a chat "yes" never creates
 * (D-EC2): the panel answers with the tap-to-create line and the
 * card stays on screen. */
const BARE_AFFIRMATION =
  /^(yes|yeah|yep|ok|okay|sure|please do|go ahead|create it|do it|تمام|أيوه|ايوه|اه|ماشي|يلا|اعملها|اعملها يلا)[.!]*$/i;

export function isBareAffirmation(message: string): boolean {
  return BARE_AFFIRMATION.test(message.trim());
}

/** The proposal back to slots (Not yet keeps the session's
 * collection, so "create it" later returns the card without
 * re-asking — the card is the correction surface). */
export function proposalToSlots(proposal: AiCreateProposal): AiCreateSlots {
  return {
    name: proposal.name,
    nameAssumed: proposal.nameAssumed,
    date: proposal.date.slice(0, 10),
    time: proposal.date.slice(11, 16),
    timeAssumed: proposal.timeAssumed,
    venueId: proposal.venueId,
    venueAssumed: proposal.venueAssumed,
    guestCount: proposal.guestCount,
    countExact: proposal.countExact,
    meals: proposal.meals,
    mealNames: proposal.mealNames,
    mealNamesAr: proposal.mealNamesAr,
    mealsAssumed: proposal.mealsAssumed,
    linkMode: proposal.linkMode,
    doorMode: proposal.doorMode,
    eventType: proposal.eventType,
    typeAssumed: proposal.typeAssumed,
    templateId: proposal.templateId ?? undefined,
    foodAsked: true,
    seatingOff: proposal.seatingOff,
  };
}

/** The kind a question is most likely drafting, for the partial
 * card fallback only (the done frame's kind is authoritative).
 * Chip taps carry their kind; free text falls back to the page's
 * default (reminder on dashboard/guests, invitation elsewhere) —
 * the same rule as the server's generic-verb fallback. */
export function kindForMessage(
  dict: Dict,
  message: string,
  pageKind: AiPageKind,
): AiPanelKind {
  const chipKinds: Array<[string, AiPanelKind]> = [
    [dict.aiPanelChipHomeInvitation, "invitation"],
    [dict.aiPanelChipDashReminder, "reminder"],
    [dict.aiPanelChipNewInvitation, "invitation"],
    [dict.aiPanelChipNewVenue, "invitation"],
    [dict.aiPanelChipNewDressCode, "invitation"],
    [dict.aiPanelChipSettingsThankYou, "thank-you"],
    [dict.aiPanelChipSettingsDoorNote, "note"],
    [dict.aiPanelChipSettingsInvitation, "invitation"],
    [dict.aiPanelChipGuestsReminder, "reminder"],
    [dict.aiPanelChipEditorStory, "story"],
    [dict.aiPanelChipEditorStoryRewrite, "story"],
    [dict.aiPanelChipEditorProgramme, "programme"],
    [dict.aiPanelChipEditorProgrammeImprove, "programme"],
  ];
  for (const [chip, kind] of chipKinds) {
    if (message.trim() === chip.trim()) return kind;
  }
  return pageKind === "dashboard" || pageKind === "guests" ? "reminder" : "invitation";
}

/** The provider state the stream/actions hooks close over — passed
 * explicitly so the hooks live in shared code (row 7) instead of
 * one 1,482-line leaf. Same values, same identities. */
export interface AiPanelDeps {
  dict: Dict;
  lang: Lang;
  router: { push: (href: string) => void };
  registration: AiPanelRegistration | null;
  panelContext: AiPanelContext | null;
  selectedEventId: string | null;
  streamingExchangeId: string | null;
  pickEvent: { message: string; variation?: AiPanelVariation } | null;
  itemsRef: MutableRefObject<AiListItem[]>;
  abortRef: MutableRefObject<AbortController | null>;
  stopReasonRef: MutableRefObject<"stop" | "close" | "scope" | "watchdog" | null>;
  watchdogFiredRef: MutableRefObject<boolean>;
  lastFrameAtRef: MutableRefObject<number>;
  setItems: Dispatch<SetStateAction<AiListItem[]>>;
  setSending: Dispatch<SetStateAction<boolean>>;
  setStreamingExchangeId: Dispatch<SetStateAction<string | null>>;
  setPickEvent: Dispatch<
    SetStateAction<{ message: string; variation?: AiPanelVariation } | null>
  >;
  setSelectedEventId: Dispatch<SetStateAction<string | null>>;
  setInputValue: Dispatch<SetStateAction<string>>;
  setComposerExchangeId: Dispatch<SetStateAction<string | null>>;
  setSuggestionDismissed: Dispatch<SetStateAction<boolean>>;
  updateExchange: (id: string, patch: Partial<AiExchange>) => void;
  addExchange: (exchange: AiExchange) => void;
  addNotice: (notice: AiListNotice) => void;
  abortStream: (reason: "stop" | "close" | "scope" | "watchdog") => void;
  closePanel: () => void;
}
