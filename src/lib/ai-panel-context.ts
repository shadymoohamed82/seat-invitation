/**
 * Assistant panel — React context + hook (src/lib, not the feature).
 *
 * The context object lives here, next to the types, because the
 * feature-boundary checker (R2/R6) forbids feature leaves
 * importing each other: the panel and the per-page registration
 * both consume the hook, and the provider (a feature leaf) is the
 * one that provides the value. If the context lived in the
 * provider file, every consumer would deep-import the provider
 * leaf. Shared code never imports from `src/features/`, so this
 * file only imports the shared types + React.
 *
 * The stateful provider implementation stays in the feature
 * (`src/features/ai-assistant/provider.tsx`); it imports this
 * context object and provides the value. The feature's public
 * `index.ts` re-exports the hook.
 */
"use client";

import { createContext, useContext, type RefObject } from "react";
import type {
  AiIconState,
  AiListItem,
  AiPanelContext,
  AiPanelRegistration,
  AiPanelTone,
  AiPanelVariation,
} from "./ai-panel-types";

export interface AiAssistantContextValue {
  open: boolean;
  items: AiListItem[];
  registration: AiPanelRegistration | null;
  panelContext: AiPanelContext | null;
  sending: boolean;
  streamingExchangeId: string | null;
  suggestion: { awaiting: number; daysToGo: number } | null;
  suggestionDismissed: boolean;
  dotVisible: boolean;
  iconState: AiIconState;
  keyboardOpen: boolean;
  offline: boolean;
  composerExchangeId: string | null;
  pickEvent: { message: string; variation?: AiPanelVariation } | null;
  inputValue: string;
  /** The icon button's ref — the provider owns it (closePanel
   * returns focus to the icon); the index shell passes it to the
   * icon element. */
  iconRef: RefObject<HTMLButtonElement | null>;
  setInputValue: (v: string) => void;
  setKeyboardOpen: (v: boolean) => void;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  send: (
    message: string,
    variation?: AiPanelVariation,
    opts?: { exchangeId?: string; append?: boolean; eventIdOverride?: string },
  ) => void;
  sendChip: (chipText: string) => void;
  stop: () => void;
  continueExchange: (id: string) => void;
  discardPartial: (id: string) => void;
  retryExchange: (id: string) => void;
  editDraft: (id: string, text: string) => void;
  toneDraft: (id: string, tone: AiPanelTone) => void;
  shorterLonger: (id: string, hint: "shorter" | "longer") => void;
  tryAnother: (id: string) => void;
  approveDraft: (id: string) => void;
  dismissDraft: (id: string) => void;
  startOver: (id: string) => void;
  restoreVariant: (id: string, n: number) => void;
  copyNote: (id: string) => void;
  viewDraft: (id: string) => void;
  pickEventCard: (eventId: string) => void;
  dismissSuggestion: () => void;
  openComposer: (exchangeId: string) => void;
  closeComposer: () => void;
  setRegistration: (r: AiPanelRegistration | null) => void;
  setPanelContext: (c: AiPanelContext | null) => void;
  noteMovedTo: (page: string, event: string) => void;
  goSignIn: () => void;
}

export const AiAssistantContext = createContext<AiAssistantContextValue | null>(null);

export function useAiAssistant(): AiAssistantContextValue {
  const ctx = useContext(AiAssistantContext);
  if (!ctx) throw new Error("useAiAssistant must be used inside AiAssistantProvider");
  return ctx;
}
