/**
 * Assistant panel — chrome (proposal §4, UX-NOTES §2–§6).
 *
 * Black panel in both themes. Phone: bottom sheet, max-height
 * 78dvh of the visual viewport, dimmed 40% backdrop that blocks
 * interaction, swipe-down / ✕ / Esc closes, focus contained.
 * Tablet/desktop: docked card (360/380 px), non-modal — the page
 * behind stays clickable, no backdrop, no outside-click close.
 * Panel bottom = icon top + 12 px gap, so the icon stays visible
 * below the card as the close target.
 *
 * Header: eyebrow → title (D-AS4) → scope line → close ✕ (44 px).
 * Message list: chronological question → answer pairs; the
 * question is a small letterspaced-caps label (never a bubble);
 * the answer is serif on black with a gold rule on the
 * inline-start side. Chips row above the input, below the last
 * answer (writing chips only, D-SH8 fixed set — UX-NOTES §8.9).
 * Input one line growing to max 3 lines, sticky bottom. Footer
 * disclosure verbatim from Stage 1.
 *
 * Auto-scroll pauses when the user is >48 px above the bottom,
 * with a `newBelow` pill. History caps at 20 exchanges.
 */
"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { subscribeAiPanelPreviewFacts, type AiPanelPreviewFacts } from "@/lib/ai-panel-bridge";
import { useAiAssistant } from "@/lib/ai-panel-context";
import { dispatchAiPanelView } from "@/lib/ai-panel-bridge";
import type {
  AiCreateProposal,
  AiDraftCardProps,
  AiExchange,
  AiPageKind,
  AiProposalCardProps,
  AiReminderComposerProps,
} from "@/lib/ai-panel-types";

const CHIPS_BY_PAGE: Record<AiPageKind, string[]> = {
  // Creation first (C-CARD-8): [Create my event] + the page's
  // SHIPPED writing chips only — never the HELD "How many
  // confirmed" chip. On event pages the chip is "Create another
  // event" (the host already has an event open).
  home: ["aiCreateChipCreateEvent", "aiPanelChipHomeInvitation"],
  dashboard: ["aiCreateChipCreateAnother", "aiPanelChipDashReminder"],
  new: ["aiCreateChipCreateEvent", "aiPanelChipNewInvitation", "aiPanelChipNewVenue", "aiPanelChipNewDressCode"],
  settings: ["aiCreateChipCreateAnother", "aiPanelChipSettingsThankYou", "aiPanelChipSettingsDoorNote", "aiPanelChipSettingsInvitation"],
  guests: ["aiCreateChipCreateAnother", "aiPanelChipGuestsReminder"],
  duplicate: ["aiCreateChipCreateAnother", "aiPanelChipNewInvitation"],
};

function waitingLine(
  exchange: AiExchange,
  dict: Record<string, string>,
  slow: boolean,
): string {
  if (slow) return dict.aiWriteLoadingSlow;
  if (exchange.waitingHint === "shorter") return dict.aiWriteLoadingShorter;
  if (exchange.waitingHint === "longer") return dict.aiWriteLoadingLonger;
  const tone = exchange.draft?.tone;
  if (tone === "formal") return dict.aiWriteLoadingFormal;
  if (tone === "joyful") return dict.aiWriteLoadingJoyful;
  if (tone === "warm" && exchange.draft?.tone) return dict.aiWriteLoadingWarmer;
  switch (exchange.kind) {
    case "reminder":
      return dict.aiPanelLoadingReminder;
    case "thank-you":
      return dict.aiPanelLoadingThankYou;
    case "note":
      return dict.aiPanelLoadingNote;
    default:
      return dict.aiWriteLoadingDraft;
  }
}

/**
 * The draft card, the proposal card, the success card and the
 * reminder composer arrive as components injected by the feature
 * index (D-B7): this leaf cannot import the draft-card / composer
 * leaves (R2/R6), so the composition root passes them in. Their
 * prop contracts live in shared types (`src/lib/ai-panel-types.ts`).
 */
export function AiPanel({
  DraftCard,
  ProposalCard,
  SuccessCard,
  Composer,
}: {
  DraftCard: ComponentType<AiDraftCardProps>;
  ProposalCard: ComponentType<AiProposalCardProps>;
  SuccessCard: ComponentType<{
    created: import("@/lib/ai-panel-types").AiCreateCreatedEvent;
    onViewDashboard: () => void;
    onAddGuests: () => void;
    onDraftInvite: () => void;
    onDismiss: () => void;
  }>;
  Composer: ComponentType<AiReminderComposerProps>;
}) {
  const ai = useAiAssistant();
  const { dict, lang } = useLang();
  const router = useRouter();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const touchStartYRef = useRef<number | null>(null);
  const [showNewBelow, setShowNewBelow] = useState(false);
  const [showSlow, setShowSlow] = useState(false);
  const [showSuggestion, setShowSuggestion] = useState(false);
  const [previewFacts, setPreviewFacts] = useState<AiPanelPreviewFacts | null>(null);

  const registration = ai.registration;
  const panelContext = ai.panelContext;
  const pageKind: AiPageKind = registration?.pageKind ?? "dashboard";
  const eventId = registration?.eventId ?? null;
  const eventName =
    panelContext?.eventName ?? previewFacts?.name ?? "";
  const isDemo = panelContext?.isDemo ?? false;

  // The /events/new eyebrow follows the typed name live (UX-NOTES §8.12).
  useEffect(() => subscribeAiPanelPreviewFacts(setPreviewFacts), []);

  // Focus the input on open; the page behind stays where it was.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // The suggestion line shows when the panel opens with a pending
  // suggestion; asking anything else dismisses it.
  useEffect(() => {
    if (ai.suggestion && !ai.suggestionDismissed) setShowSuggestion(true);
  }, [ai.suggestion, ai.suggestionDismissed]);
  useEffect(() => {
    if (ai.items.some((i) => i.type === "exchange")) setShowSuggestion(false);
  }, [ai.items]);

  // Slow line, once, over ~8 s.
  useEffect(() => {
    setShowSlow(false);
    if (!ai.streamingExchangeId) return;
    const t = setTimeout(() => setShowSlow(true), 8000);
    return () => clearTimeout(t);
  }, [ai.streamingExchangeId]);

  // Auto-scroll: follow the stream while the host is at the bottom;
  // pause + show the pill when they scrolled up to re-read.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowNewBelow(false);
    } else {
      setShowNewBelow(true);
    }
  }, [ai.items]);

  const onListScroll = (): void => {
    const el = listRef.current;
    if (!el) return;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 48;
    if (nearBottomRef.current) setShowNewBelow(false);
  };

  const eyebrow =
    pageKind === "home"
      ? dict.aiPanelEyebrowHome
      : pageKind === "dashboard"
        ? dict.aiPanelEyebrowDashboard.replace("{event}", eventName)
        : pageKind === "guests"
          ? dict.aiPanelEyebrowGuests.replace("{event}", eventName)
          : pageKind === "settings"
            ? dict.aiPanelEyebrowSettings.replace("{event}", eventName)
            : pageKind === "new"
              ? eventName
                ? dict.aiPanelEyebrowNew.replace("{event}", eventName)
                : dict.aiPanelEyebrowNewFallback
              : `${eventName} — ${dict.duplicateEvent}`;

  const scopeLine =
    pageKind === "home"
      ? dict.aiPanelScopeHome
      : pageKind === "new"
        ? dict.aiPanelScopeNew
        : isDemo
          ? dict.aiPanelScopeDemo
          : dict.aiPanelScopeEvent;

  // During creation (CARD-DESIGN §6): the header names the new
  // event, and the scope line says nothing is created yet.
  const activeCreation = [...ai.items]
    .reverse()
    .find(
      (i) =>
        i.type === "exchange" &&
        i.exchange.creating &&
        i.exchange.status !== "created",
    ) as { type: "exchange"; exchange: AiExchange } | undefined;
  const creationEyebrow = activeCreation ? dict.aiCreateEyebrowCreating : eyebrow;
  const creationScopeLine = activeCreation ? dict.aiCreateScopeCreating : scopeLine;

  // The proposal card is on screen while a creation exchange is
  // streaming a proposal or holds a validated one (C-CARD-15):
  // the panel input hides, the row editor is the typing surface.
  const proposalOnScreen = ai.items.some(
    (i) =>
      i.type === "exchange" &&
      i.exchange.creating &&
      (i.exchange.proposal !== null ||
        i.exchange.proposalPartial !== null) &&
      i.exchange.status !== "created",
  );

  const capabilities = panelContext?.capabilities;
  // Slice 5 icon honesty: demo copy keys off the demo scope, not
  // the (unbuilt, always-false) query capability.
  const panelTitle = isDemo
    ? dict.aiPanelPanelTitleDemo
    : dict.aiPanelPanelTitle;
  const chips = (CHIPS_BY_PAGE[pageKind] ?? [])
    // Creation chips follow the server capability (W2-10): no
    // creation from the demo in v1 (C-CARD-13) — demo visitors
    // get the D4 funnel to /events/new after sign-in.
    .filter(
      (key) =>
        (capabilities ? capabilities.create : !isDemo) ||
        (key !== "aiCreateChipCreateEvent" && key !== "aiCreateChipCreateAnother"),
    )
    .map((key) => dict[key as keyof typeof dict] as unknown as string);

  const sendInput = (): void => {
    const value = ai.inputValue.trim();
    if (!value || ai.sending) return;
    ai.setInputValue("");
    ai.send(value);
  };

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === "Escape") {
      ai.closePanel();
      return;
    }
    // Phone sheet: focus stays inside while open (UX-NOTES §8.7).
    // Desktop: no trap — the panel is non-modal by design.
    if (e.key === "Tab" && window.innerWidth < 768 && panelRef.current) {
      const focusables = [...panelRef.current.querySelectorAll<HTMLElement>(
        "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
      )].filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const writeMyself = (exchange: AiExchange): void => {
    // Closes the panel and focuses the message field (invitation /
    // thank-you); a reminder's manual path is the guest list and
    // the dashboard's own Remind buttons, so it just closes.
    ai.closePanel();
    if (exchange.kind === "invitation" || exchange.kind === "thank-you") {
      // The form's view handler focuses/scrolls to the field.
      dispatchAiPanelView(exchange.kind);
    }
  };

  const seeList = (): void => {
    ai.closePanel();
    if (eventId) router.push(`/events/${eventId}/guests`);
  };

  const renderFallback = (exchange: AiExchange): React.ReactNode => {
    const code = exchange.errorCode;
    if (code === "NO_KEY") {
      return (
        <div>
          <p className="font-serif text-base leading-relaxed">{dict.aiWriteNoKeyBody}</p>
          <button type="button" onClick={() => writeMyself(exchange)} className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
            {dict.aiWriteWriteMyself}
          </button>
        </div>
      );
    }
    if (code === "R-QUOTA") {
      return (
        <div>
          <p className="font-serif text-lg">{dict.aiPanelQuotaTitle}</p>
          <p className="mt-1 font-serif text-base leading-relaxed">{dict.aiPanelQuotaBody}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => writeMyself(exchange)} className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
              {dict.aiWriteWriteMyself}
            </button>
            <button type="button" onClick={seeList} className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
              {dict.aiPanelSeeList}
            </button>
          </div>
        </div>
      );
    }
    if (code === "SESSION") {
      return (
        <div>
          <p className="font-serif text-base leading-relaxed">{dict.aiPanelSessionBody}</p>
          <button type="button" onClick={ai.goSignIn} className="btn-gold mt-3 rounded-full px-4 py-2 text-sm font-semibold">
            {dict.aiPanelSignIn}
          </button>
        </div>
      );
    }
    if (code === "OFFLINE") {
      return (
        <div>
          <p className="font-serif text-base leading-relaxed">{dict.aiPanelOfflineBody}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={seeList} className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
              {dict.aiPanelSeeList}
            </button>
            <button type="button" onClick={() => writeMyself(exchange)} className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
              {dict.aiWriteWriteMyself}
            </button>
          </div>
        </div>
      );
    }
    const body =
      code === "BUSY"
        ? dict.aiWriteBusyBody
        : code === "TIMEOUT"
          ? dict.aiWriteTimeoutBody
          : dict.aiPanelModelBody;
    return (
      <div>
        <p className="font-serif text-base leading-relaxed">{body}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {exchange.retryable && (
            <button type="button" onClick={() => ai.retryExchange(exchange.id)} className="text-sm font-semibold underline">
              {dict.aiWriteTryAgain}
            </button>
          )}
          <button type="button" onClick={() => writeMyself(exchange)} className="text-sm underline opacity-70">
            {dict.aiWriteWriteMyself}
          </button>
        </div>
      </div>
    );
  };

  /**
   * Event creation exchanges (D-EC1, CARD-DESIGN.md): the question
   * (small caps) → the running summary receipt → the proposal
   * card (paper) or the success card (black, gold left rule).
   * The input hides while a proposal is on screen (C-CARD-15);
   * the panel input area checks `proposalOnScreen` below.
   */
  const renderCreationExchange = (exchange: AiExchange, streaming: boolean): React.ReactNode => {
    const summary = exchange.createSummary;
    const summaryBlock = summary ? (
      <div className="mt-2 space-y-0.5 text-sm opacity-80">
        <p>
          <span className="opacity-60">{dict.aiCreateSummaryEvent} — </span>
          {summary.event}
        </p>
        <p>
          <span className="opacity-60">{dict.aiCreateSummaryWhen} — </span>
          {summary.when}
        </p>
        <p>
          <span className="opacity-60">{dict.aiCreateSummaryWhere} — </span>
          {summary.where}
        </p>
        <p>
          <span className="opacity-60">{dict.aiCreateSummaryGuests} — </span>
          {summary.guests}
        </p>
        <p>
          <span className="opacity-60">{dict.aiCreateSummaryMeals} — </span>
          {summary.meals}
        </p>
      </div>
    ) : null;

    const chipsBlock = exchange.createChips && exchange.createChips.length > 0 ? (
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
        {exchange.createChips.map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={ai.sending}
            onClick={() => ai.sendCreateChip(exchange.id, chip)}
            className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
          >
            {chip.label}
          </button>
        ))}
      </div>
    ) : null;

    const createManually = (): void => {
      // The manual path needs a proposal to pre-fill from; with
      // no card yet, the collected slots are the prefill instead.
      if (exchange.proposal) {
        ai.createManually(exchange.id, exchange.proposal);
        return;
      }
      ai.closePanel();
      router.push("/events/new");
    };

    // B4 — a scoped R-CF note from this turn: the refusal frame
    // arrived before the question/proposal done frame, and the
    // done handler keeps refusalCode/refusalAnswer. The note is
    // shown under the card/question so the host sees what was
    // refused AND what proceeds; it clears on the next send.
    const refusalNote =
      exchange.refusalCode === "R-CF" && exchange.refusalAnswer ? (
        <p className="mt-2 text-xs opacity-70">{exchange.refusalAnswer}</p>
      ) : null;

    const renderCreationFallback = (): React.ReactNode => {
      const code = exchange.errorCode;
      if (code === "NO_KEY") {
        return (
          <div>
            <p className="font-serif text-base leading-relaxed">{dict.aiCreateNoKeyBody}</p>
            <button type="button" onClick={createManually} className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
              {dict.aiCreateCreateManually}
            </button>
          </div>
        );
      }
      if (code === "R-QUOTA") {
        return (
          <div>
            <p className="font-serif text-lg">{dict.aiPanelQuotaTitle}</p>
            <p className="mt-1 font-serif text-base leading-relaxed">{dict.aiCreateQuotaBody}</p>
            <button type="button" onClick={createManually} className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
              {dict.aiCreateCreateManually}
            </button>
          </div>
        );
      }
      if (code === "SESSION") {
        return (
          <div>
            <p className="font-serif text-base leading-relaxed">{dict.aiPanelSessionBody}</p>
            <button type="button" onClick={ai.goSignIn} className="btn-gold mt-3 rounded-full px-4 py-2 text-sm font-semibold">
              {dict.aiPanelSignIn}
            </button>
          </div>
        );
      }
      if (code === "OFFLINE") {
        return (
          <div>
            <p className="font-serif text-base leading-relaxed">{dict.aiPanelOfflineBody}</p>
            <button type="button" onClick={createManually} className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
              {dict.aiCreateCreateManually}
            </button>
          </div>
        );
      }
      const body =
        code === "BUSY"
          ? dict.aiWriteBusyBody
          : code === "TIMEOUT"
            ? dict.aiCreateTimeoutBody
            : dict.aiPanelModelBody;
      return (
        <div>
          <p className="font-serif text-base leading-relaxed">{body}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {exchange.retryable && (
              <button type="button" onClick={() => ai.retryExchange(exchange.id)} className="text-sm font-semibold underline">
                {dict.aiWriteTryAgain}
              </button>
            )}
            <button type="button" onClick={createManually} className="text-sm underline opacity-70">
              {dict.aiCreateCreateManually}
            </button>
          </div>
        </div>
      );
    };

    return (
      <div className="py-3">
        <p className="eyebrow opacity-60">{exchange.question}</p>
        {exchange.status === "created" && exchange.createdEvent && (
          <div className="ai-answer-rule mt-2">
            {exchange.createdDismissed ? (
              <p className="text-sm opacity-70">
                {dict.aiCreateCreatedLine.replace("{name}", exchange.createdEvent.name)}
              </p>
            ) : (
              <SuccessCard
                created={exchange.createdEvent}
                onViewDashboard={() => {
                  ai.closePanel();
                  router.push(`/events/${exchange.createdEvent?.id}`);
                }}
                onAddGuests={() => {
                  ai.closePanel();
                  router.push(`/events/${exchange.createdEvent?.id}/guests`);
                }}
                onDraftInvite={() => ai.draftInviteForCreated(exchange.id)}
                onDismiss={() => ai.dismissCreated(exchange.id)}
              />
            )}
          </div>
        )}
        {exchange.status === "streaming" && (
          <div className="ai-answer-rule mt-2">
            <ProposalCard
              proposal={null}
              partial={exchange.proposalPartial ?? null}
              streaming={true}
              creating={false}
              venues={exchange.createVenues ?? []}
              eventName={eventName}
              onConfirm={() => undefined}
              onNotYet={(p) => ai.notYetCreate(exchange.id, p)}
              onStartOver={() => ai.startOverCreate(exchange.id)}
              onCreateManually={(p) => ai.createManually(exchange.id, p)}
              onRetryCreate={() => ai.retryCreate(exchange.id)}
            />
            <div className="mt-2">
              <button
                type="button"
                onClick={ai.stop}
                className="flex h-11 items-center rounded-full border px-4 text-sm font-semibold"
                style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
              >
                {dict.aiPanelStop}
              </button>
            </div>
          </div>
        )}
        {exchange.status === "done" && exchange.proposal && (
          <div className="ai-answer-rule mt-2">
            <ProposalCard
              proposal={exchange.proposal}
              partial={null}
              streaming={false}
              creating={exchange.confirming ?? false}
              createError={exchange.createError ?? null}
              createFailures={exchange.createFailures ?? 0}
              venues={exchange.createVenues ?? []}
              eventName={eventName}
              onConfirm={(p) => ai.confirmCreate(exchange.id, p)}
              onNotYet={(p) => ai.notYetCreate(exchange.id, p)}
              onStartOver={() => ai.startOverCreate(exchange.id)}
              onCreateManually={(p) => ai.createManually(exchange.id, p)}
              onRetryCreate={() => ai.retryCreate(exchange.id)}
            />
            {exchange.text && (
              <p className="mt-2 text-xs opacity-70">{exchange.text}</p>
            )}
            {refusalNote}
          </div>
        )}
        {exchange.status === "done" && !exchange.proposal && exchange.createQuestion && (
          <div className="ai-answer-rule mt-2">
            <p className="whitespace-pre-wrap font-serif text-base leading-relaxed">
              {exchange.createQuestion.text}
            </p>
            {refusalNote}
            {summaryBlock}
            {chipsBlock}
          </div>
        )}
        {exchange.status === "done" && !exchange.proposal && !exchange.createQuestion && exchange.text && (
          <div className="ai-answer-rule mt-2">
            <p className="whitespace-pre-wrap font-serif text-base leading-relaxed">{exchange.text}</p>
            {summaryBlock}
            {chipsBlock}
          </div>
        )}
        {(exchange.status === "stopped" || exchange.status === "partial") && (
          <div className="mt-2">
            <div className="ai-answer-rule-dashed" style={{ opacity: 0.7 }}>
              <ProposalCard
                proposal={null}
                partial={exchange.proposalPartial ?? null}
                streaming={false}
                creating={false}
                venues={exchange.createVenues ?? []}
                eventName={eventName}
                onConfirm={() => undefined}
                onNotYet={(p) => ai.notYetCreate(exchange.id, p)}
                onStartOver={() => ai.startOverCreate(exchange.id)}
                onCreateManually={(p) => ai.createManually(exchange.id, p)}
                onRetryCreate={() => ai.retryCreate(exchange.id)}
              />
            </div>
            <p className="mt-2 text-xs opacity-80">{dict.aiCreatePartialNote}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => ai.continueExchange(exchange.id)} className="btn-gold rounded-full px-4 py-2 text-sm font-semibold">
                {dict.aiPanelContinue}
              </button>
              <button type="button" onClick={() => ai.discardPartial(exchange.id)} className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
                {dict.aiPanelDiscardPartial}
              </button>
            </div>
          </div>
        )}
        {exchange.status === "refusal" && (
          <div className="ai-answer-rule mt-2">
            <p className="whitespace-pre-wrap font-serif text-base leading-relaxed">{exchange.refusalAnswer ?? exchange.text}</p>
            {(exchange.refusalCode === "R-GOTO-NEW" || exchange.refusalCode === "R-DEMO") && (
              <button type="button" onClick={createManually} className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
                {dict.aiCreateCreateManually}
              </button>
            )}
            {summaryBlock}
          </div>
        )}
        {exchange.status === "error" && (
          <div className="ai-answer-rule mt-2">{renderCreationFallback()}</div>
        )}
      </div>
    );
  };

  const renderExchange = (exchange: AiExchange): React.ReactNode => {
    const streaming = exchange.id === ai.streamingExchangeId;
    if (exchange.creating) {
      return renderCreationExchange(exchange, streaming);
    }
    return (
      <div className="py-3">
        <p className="eyebrow opacity-60">{exchange.question}</p>
        {exchange.status === "streaming" && (
          <div className="ai-answer-rule mt-2">
            {!exchange.text ? (
              <p className="font-serif text-base leading-relaxed">
                <span className="opacity-70">{waitingLine(exchange, dict as unknown as Record<string, string>, showSlow)}</span>
              </p>
            ) : exchange.kind ? (
              <DraftCard
                draft={
                  exchange.draft ?? {
                    kind: exchange.kind,
                    tone: "warm" as const,
                    text: exchange.text,
                    edited: false,
                    validated: false,
                    partial: false,
                    variants: [],
                    variantLimitShown: false,
                    landed: null,
                    dismissed: false,
                  }
                }
                eventName={eventName}
                streaming={true}
                onEdit={(text) => ai.editDraft(exchange.id, text)}
                onTone={(tone) => ai.toneDraft(exchange.id, tone)}
                onShorterLonger={(hint) => ai.shorterLonger(exchange.id, hint)}
                onTryAnother={() => ai.tryAnother(exchange.id)}
                onApprove={() => ai.approveDraft(exchange.id)}
                onDismiss={() => ai.dismissDraft(exchange.id)}
                onStartOver={() => ai.startOver(exchange.id)}
                onRestoreVariant={(n) => ai.restoreVariant(exchange.id, n)}
                onCopyNote={() => ai.copyNote(exchange.id)}
                onView={() => ai.viewDraft(exchange.id)}
              />
            ) : (
              <p className="whitespace-pre-wrap font-serif text-base leading-relaxed">{exchange.text}</p>
            )}
          </div>
        )}
        {exchange.status === "done" && exchange.draft && (
          <div className="ai-answer-rule mt-2">
            <DraftCard
              draft={exchange.draft}
              eventName={eventName}
              streaming={false}
              onEdit={(text) => ai.editDraft(exchange.id, text)}
              onTone={(tone) => ai.toneDraft(exchange.id, tone)}
              onShorterLonger={(hint) => ai.shorterLonger(exchange.id, hint)}
              onTryAnother={() => ai.tryAnother(exchange.id)}
              onApprove={() => ai.approveDraft(exchange.id)}
              onDismiss={() => ai.dismissDraft(exchange.id)}
              onStartOver={() => ai.startOver(exchange.id)}
              onRestoreVariant={(n) => ai.restoreVariant(exchange.id, n)}
              onCopyNote={() => ai.copyNote(exchange.id)}
              onView={() => ai.viewDraft(exchange.id)}
            />
            {exchange.refusalAnswer && (
              <p className="mt-2 text-xs opacity-70">{exchange.refusalAnswer}</p>
            )}
            {ai.composerExchangeId === exchange.id && exchange.draft.landed === "reminder" && eventId && (
              <Composer
                eventId={eventId}
                draftText={exchange.draft.text}
                onClose={ai.closeComposer}
              />
            )}
          </div>
        )}
        {exchange.status === "done" && !exchange.draft && exchange.text && (
          <div className="ai-answer-rule mt-2">
            <p className="whitespace-pre-wrap font-serif text-base leading-relaxed">{exchange.text}</p>
          </div>
        )}
        {exchange.status === "notYet" && (
          <div className="ai-answer-rule mt-2">
            <p className="whitespace-pre-wrap font-serif text-base leading-relaxed">{exchange.text}</p>
          </div>
        )}
        {(exchange.status === "stopped" || exchange.status === "partial") && (
          <div className="mt-2">
            {exchange.draft ? (
              <div className="ai-answer-rule-dashed">
                <DraftCard
                  draft={exchange.draft}
                  eventName={eventName}
                  streaming={false}
                  onEdit={(text) => ai.editDraft(exchange.id, text)}
                  onTone={(tone) => ai.toneDraft(exchange.id, tone)}
                  onShorterLonger={(hint) => ai.shorterLonger(exchange.id, hint)}
                  onTryAnother={() => ai.tryAnother(exchange.id)}
                  onApprove={() => ai.approveDraft(exchange.id)}
                  onDismiss={() => ai.dismissDraft(exchange.id)}
                  onStartOver={() => ai.startOver(exchange.id)}
                  onRestoreVariant={(n) => ai.restoreVariant(exchange.id, n)}
                  onCopyNote={() => ai.copyNote(exchange.id)}
                  onView={() => ai.viewDraft(exchange.id)}
                />
              </div>
            ) : (
              <div className="ai-answer-rule-dashed">
                <p className="whitespace-pre-wrap font-serif text-base leading-relaxed opacity-70">{exchange.text}</p>
              </div>
            )}
            <p className="mt-2 text-xs opacity-80">
              {exchange.status === "stopped" ? dict.aiPanelStoppedNote : dict.aiPanelPartialNote}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => ai.continueExchange(exchange.id)} className="btn-gold rounded-full px-4 py-2 text-sm font-semibold">
                {dict.aiPanelContinue}
              </button>
              <button type="button" onClick={() => ai.discardPartial(exchange.id)} className="rounded-full border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline-strong)" }}>
                {dict.aiPanelDiscardPartial}
              </button>
            </div>
          </div>
        )}
        {exchange.status === "refusal" && (
          <div className="ai-answer-rule mt-2">
            <p className="whitespace-pre-wrap font-serif text-base leading-relaxed">{exchange.refusalAnswer ?? exchange.text}</p>
          </div>
        )}
        {exchange.status === "error" && (
          <div className="ai-answer-rule mt-2">{renderFallback(exchange)}</div>
        )}
        {exchange.status === "pickEvent" && (
          <div className="mt-2">
            <p className="font-serif text-base leading-relaxed">{dict.aiPanelPickEvent}</p>
            <div className="mt-2 space-y-2">
              {(registration?.events ?? []).map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => ai.pickEventCard(ev.id)}
                  className="block w-full rounded-xl border px-3 py-2 text-left"
                  style={{ borderColor: "var(--gold-hairline-strong)" }}
                >
                  <span className="block font-serif text-base">{ev.name}</span>
                  <span className="block text-xs opacity-60">{ev.date}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="ai-panel-backdrop" onClick={ai.closePanel} aria-hidden="true" />
      <div
        ref={panelRef}
        className="ai-panel"
        role="dialog"
        aria-label={panelTitle}
        onKeyDown={onKeyDown}
      >
        {/* Phone drag handle (swipe-down closes). */}
        <div
          className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full md:hidden"
          style={{ background: "var(--gold-hairline-strong)" }}
          onTouchStart={(e) => {
            touchStartYRef.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            const start = touchStartYRef.current;
            touchStartYRef.current = null;
            if (start !== null && e.changedTouches[0].clientY - start > 80) ai.closePanel();
          }}
        />
        <div className="flex items-start justify-between gap-3 px-4 pt-3">
          <div className="min-w-0">
            <p className="eyebrow" style={{ color: "var(--brand-gold-light)" }}>{creationEyebrow}</p>
            <h2 className="mt-1 font-serif text-xl leading-tight">{panelTitle}</h2>
            <p className="mt-0.5 text-xs opacity-60">{creationScopeLine}</p>
          </div>
          <button
            type="button"
            onClick={ai.closePanel}
            aria-label={dict.aiPanelClosePanel}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-lg"
            style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
          >
            ✕
          </button>
        </div>

        <div
          ref={listRef}
          onScroll={onListScroll}
          className="min-h-0 flex-1 overflow-y-auto px-4"
        >
          {showSuggestion && ai.suggestion && (
            <div className="flex items-start justify-between gap-2 border-b py-3" style={{ borderColor: "var(--gold-hairline)" }}>
              <p className="text-sm" style={{ color: "var(--brand-gold-light)" }}>
                {dict.aiPanelSuggestion
                  .replace("{n}", String(ai.suggestion.awaiting))
                  .replace("{d}", String(ai.suggestion.daysToGo))}
              </p>
              <button
                type="button"
                onClick={ai.dismissSuggestion}
                aria-label={dict.aiPanelDismissSuggestion}
                className="shrink-0 text-sm opacity-70"
              >
                ✕
              </button>
            </div>
          )}
          {ai.items.map((item) =>
            item.type === "exchange" ? (
              <div key={item.exchange.id}>{renderExchange(item.exchange)}</div>
            ) : (
              <p key={item.notice.id} className="py-2 text-center text-xs opacity-60">
                {item.notice.kind === "movedTo"
                  ? dict.aiPanelMovedTo
                      .replace("{page}", item.notice.page ?? "")
                      .replace("{event}", item.notice.event ?? "")
                  : item.notice.kind === "scopeChanged"
                    ? dict.aiPanelScopeChanged
                    : dict.aiPanelHistoryLimit}
              </p>
            ),
          )}
          {ai.items.length === 0 && !showSuggestion && (
            <p className="py-6 text-center text-sm opacity-50">
              {(pageKind === "home" || pageKind === "new") && !isDemo
                ? dict.aiCreateIdleLine
                : scopeLine}
            </p>
          )}
        </div>

        {showNewBelow && (
          <button
            type="button"
            onClick={() => {
              const el = listRef.current;
              if (el) el.scrollTop = el.scrollHeight;
              setShowNewBelow(false);
            }}
            className="mx-auto mb-1 rounded-full border px-3 py-1 text-xs"
            style={{ borderColor: "var(--gold-hairline-strong)" }}
          >
            {dict.aiPanelNewBelow}
          </button>
        )}

        <div className="shrink-0 px-4 pb-3">
          {!proposalOnScreen && chips.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-2" style={{ scrollbarWidth: "none" }}>
              {chips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={ai.sending}
                  onClick={() => ai.sendChip(chip)}
                  className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                  style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
                >
                  {chip}
                </button>
              ))}
            </div>
          )}
          {!proposalOnScreen && (
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={ai.inputValue}
                onChange={(e) => ai.setInputValue(e.target.value)}
                onFocus={() => ai.setKeyboardOpen(true)}
                onBlur={() => ai.setKeyboardOpen(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendInput();
                  }
                }}
                rows={1}
                placeholder={
                  isDemo
                    ? dict.aiPanelInputDemo
                    : pageKind === "home"
                      ? dict.aiPanelInputHome
                      : dict.aiPanelInputEvent
                }
                aria-label={
                  isDemo
                    ? dict.aiPanelInputDemo
                    : pageKind === "home"
                      ? dict.aiPanelInputHome
                      : dict.aiPanelInputEvent
                }
                className="max-h-[4.5rem] min-h-[2.75rem] flex-1 resize-none overflow-y-auto rounded-xl border bg-transparent px-3 py-2 text-sm"
                style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
              />
              {ai.sending ? (
                <button
                  type="button"
                  onClick={ai.stop}
                  className="flex h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold"
                  style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
                >
                  {dict.aiPanelStop}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={sendInput}
                  disabled={!ai.inputValue.trim()}
                  aria-label="Send"
                  className="btn-gold flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg disabled:opacity-40"
                >
                  ↑
                </button>
              )}
            </div>
          )}
          <p className="mt-2 text-center text-[11px] leading-snug opacity-50">
            {dict.aiWriteDisclosure}
          </p>
        </div>
      </div>
    </>
  );
}
