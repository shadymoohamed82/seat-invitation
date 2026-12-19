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
import { usePathname, useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { useAiAssistant } from "@/lib/ai-panel-context";
import { mascotSurface } from "@/lib/mascot-companion";
import { AiAssistantProvider } from "./provider";
import { AiAssistantRegistration } from "./registration";
import { AiAssistantIcon } from "./icon";
import { AiPanel } from "./panel";
import { AiDraftCard } from "./draft-card";
import { AiProposalCard } from "./proposal-card";
import { AiCreateSuccessCard } from "@/lib/ai-proposal-parts";
import { AiReminderComposer } from "./composer";
import { AiDesignTaste } from "./design-taste";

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
 * Renders the teddy disc and, where allowed, the panel.
 * Must be mounted inside AiAssistantProvider.
 *
 * Always with you (Shady 2026-12-17, rebuild slice A): on every
 * platform/organizer surface (`mascotSurface`) the draggable
 * companion disc is present even without registration or an
 * account — a tap there goes to /agent, whose signed-out hero +
 * sign-in already exists. The FULL panel keeps its stricter
 * gate below, unchanged: registration + matching server context
 * only, so no capability widens. Guest invitation, door and
 * check-in are never companion surfaces — formal stays formal.
 */
export function AiAssistantShell() {
  const ai = useAiAssistant();
  const { dict } = useLang();
  const pathname = usePathname();
  const router = useRouter();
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
            : registration.pageKind === "new" || registration.pageKind === "studio"
              ? dict.aiPanelIconTipNew
              : dict.aiPanelIconTipEvent
      : null;

  const companion = !contextMatches && mascotSurface(pathname) === "companion";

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
      {companion && (
        <AiAssistantIcon
          state="resting"
          hasSuggestion={false}
          offline={false}
          hidden={ai.keyboardOpen}
          tooltip={null}
          label={dict.aiPanelIconLabel}
          hint={dict.aiPanelHint}
          hasBottomBar={false}
          iconRef={ai.iconRef}
          onClick={() => router.push("/prepared#waiting")}
        />
      )}
      {contextMatches && ai.open && <AiPanel DraftCard={AiDraftCard} ProposalCard={AiProposalCard} SuccessCard={AiCreateSuccessCard} Composer={AiReminderComposer} DesignTaste={AiDesignTaste} />}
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
