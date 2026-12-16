/**
 * ai-assistant — the floating assistant shell (proposal §3–§4).
 *
 * Public API: the composed root (mounted once in the root
 * layout), the provider, the per-page registration, and the
 * feature-local types. The panel, icon, draft card and composer
 * are internal to the feature.
 *
 * COMPOSITION ROOT (D-B7): the boundary checker (R2/R6) forbids
 * feature leaves importing each other — only this index may
 * import the leaves, and no value cycle may exist inside
 * `src/features/`. So the shell lives HERE: it renders the icon
 * + panel (which the provider leaf cannot import) and injects
 * the draft card + composer into the panel as components (which
 * the panel leaf cannot import). Shared contracts — types,
 * context object, SSE frame reader — live in `src/lib/`
 * (`ai-panel-types.ts`, `ai-panel-context.ts`,
 * `ai-chat-frames.ts`) per the audit precedent. No behaviour
 * changes in this move: the shell renders exactly what the
 * provider used to render, with the same props.
 */
"use client";

import type { ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useAiAssistant } from "@/lib/ai-panel-context";
import { AiAssistantProvider } from "./provider";
import { AiAssistantRegistration } from "./registration";
import { AiAssistantIcon } from "./icon";
import { AiPanel } from "./panel";
import { AiDraftCard } from "./draft-card";
import { AiProposalCard } from "./proposal-card";
import { AiCreateSuccessCard } from "@/lib/ai-proposal-parts";
import { AiReminderComposer } from "./composer";

export { AiAssistantProvider, AiAssistantRegistration };
export { useAiAssistant } from "@/lib/ai-panel-context";
export type {
  AiCreateCreatedEvent,
  AiCreateProposal,
  AiCreateSlots,
  AiDraftCardData,
  AiDraftCardProps,
  AiDraftVariant,
  AiExchange,
  AiExchangeStatus,
  AiIconState,
  AiListItem,
  AiListNotice,
  AiListNoticeKind,
  AiPageKind,
  AiPanelContext,
  AiPanelEventRef,
  AiPanelKind,
  AiPanelCapabilities,
  AiPanelRegistration,
  AiPanelTone,
  AiPanelVariation,
  AiProposalCardProps,
  AiReminderComposerProps,
} from "@/lib/ai-panel-types";

/**
 * Renders the icon (only where a host page registered AND the
 * server said the caller may see it) and the panel (when open).
 * Must be mounted inside AiAssistantProvider.
 */
export function AiAssistantShell() {
  const ai = useAiAssistant();
  const { dict } = useLang();
  const { registration, panelContext } = ai;

  // Icon AND panel render only where a host page registered AND
  // the server context matches that registration's scope (W2-10):
  // a stale context from another event, a deputy surface (server
  // says invisible), or a page with no registration (door /
  // check-in / guest) shows neither — an open panel must not
  // survive navigation to a surface without the capability.
  const contextMatches = Boolean(
    registration &&
      panelContext?.visible &&
      (registration.eventId
        ? panelContext.eventId === registration.eventId
        : panelContext.scopeKind === "account"),
  );

  const tooltip =
    contextMatches && registration
      ? panelContext?.isDemo
        ? dict.aiPanelIconTipDemo
        : registration.pageKind === "home"
          ? dict.aiPanelIconTipHome
          : registration.pageKind === "guests"
            ? dict.aiPanelIconTipGuests
            : registration.pageKind === "new"
              ? dict.aiPanelIconTipNew
              : dict.aiPanelIconTipEvent
      : null;

  return (
    <>
      {contextMatches && (
        <AiAssistantIcon
          state={ai.iconState}
          hasSuggestion={ai.dotVisible}
          offline={ai.offline}
          hidden={ai.keyboardOpen}
          tooltip={tooltip}
          label={dict.aiPanelIconLabel}
          hint={dict.aiPanelHint}
          hasBottomBar={registration?.hasBottomBar ?? false}
          iconRef={ai.iconRef}
          onClick={ai.togglePanel}
        />
      )}
      {contextMatches && ai.open && <AiPanel DraftCard={AiDraftCard} ProposalCard={AiProposalCard} SuccessCard={AiCreateSuccessCard} Composer={AiReminderComposer} />}
    </>
  );
}

/**
 * The composed root: state provider + shell. Mount once in the
 * root layout, inside LanguageProvider, wrapping the children.
 */
export function AiAssistant({ children }: { children: ReactNode }) {
  return (
    <AiAssistantProvider>
      <AiAssistantShell />
      {children}
    </AiAssistantProvider>
  );
}
