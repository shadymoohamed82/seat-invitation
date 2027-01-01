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
 *
 * Row 7 split: one exchange's rendering lives in shared
 * `@/lib/ai-panel-exchange`; this leaf owns panel chrome, state,
 * scroll/focus/keyboard behaviour, chips and the input.
 */
"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { subscribeAiPanelPreviewFacts, type AiPanelPreviewFacts } from "@/lib/ai-panel-bridge";
import { useAiAssistant } from "@/lib/ai-panel-context";
import { AiPanelExchange } from "@/lib/ai-panel-exchange";
import identity from "@/components/identity33/identity.module.css";
import { aiPanelChipKeys } from "@/lib/shared/ai-journey";
import type {
  AiCreateProposal,
  AiDesignTasteProps,
  AiDraftCardProps,
  AiExchange,
  AiPageKind,
  AiProposalCardProps,
  AiReminderComposerProps,
} from "@/lib/ai-panel-types";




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
  DesignTaste,
}: {
  DesignTaste: ComponentType<AiDesignTasteProps>;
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
  // S4: taste mode replaces the list with one job — describe the
  // night, three directions, confirm. Chat input/chips hide so
  // there is one next step; closing returns to the conversation.
  const [tasteMode, setTasteMode] = useState(false);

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
            : pageKind === "new" || pageKind === "studio"
              ? eventName
                ? dict.aiPanelEyebrowNew.replace("{event}", eventName)
                : dict.aiPanelEyebrowNewFallback
              : `${eventName} — ${dict.duplicateEvent}`;

  const scopeLine =
    pageKind === "home"
      ? dict.aiPanelScopeHome
      : pageKind === "new" || pageKind === "studio"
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
  const panelTitle = tasteMode
    ? dict.designDirectionsTitle
    : isDemo
      ? dict.aiPanelPanelTitleDemo
      : dict.aiPanelPanelTitle;
  // Starter chips name the three jobs (create / ask / write) in
  // persona order, gated by server capabilities — demo writing
  // only, query never promised without the capability.
  const chipKeys = aiPanelChipKeys({ pageKind, capabilities, isDemo });
  const chips = chipKeys
    .map((key) => dict[key as keyof typeof dict] as unknown as string);
  const reminderChip =
    pageKind === "guests" ? dict.aiPanelChipGuestsReminder : dict.aiPanelChipDashReminder;
  const producerNeeds = !isDemo ? (panelContext?.producerNeeds ?? 0) : 0;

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


  return (
    <>
      <div className="ai-panel-backdrop" onClick={ai.closePanel} aria-hidden="true" />
      <div
        ref={panelRef}
        className={`ai-panel ${identity.scope}`}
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
            <p className="eyebrow" style={{ color: "var(--vivid)" }}>{creationEyebrow}</p>
            <h2 className="mt-1 text-xl font-extrabold leading-tight tracking-tight">{panelTitle}</h2>
            <p className="mt-0.5 text-xs opacity-60">{creationScopeLine}</p>
            {producerNeeds > 0 && !activeCreation && (
              <p className="mt-1 text-xs font-semibold" style={{ color: "var(--brand-gold-light)" }}>
                {dict.aiJourneyProducer.replace("{count}", String(producerNeeds))}
              </p>
            )}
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
          {tasteMode ? (
            <DesignTaste
              eventId={eventId}
              eventName={eventName}
              eventDate={panelContext?.eventDate ?? ""}
              studio={pageKind === "studio"}
              onClose={() => setTasteMode(false)}
            />
          ) : (<>
          {showSuggestion && ai.suggestion && (
            <div className="flex items-start justify-between gap-2 border-b py-3" style={{ borderColor: "var(--gold-hairline)" }}>
              <p className="text-sm" style={{ color: "var(--brand-gold-light)" }}>
                {dict.aiPanelSuggestion
                  .replace("{n}", String(ai.suggestion.awaiting))
                  .replace("{d}", String(ai.suggestion.daysToGo))}
              </p>
              <button
                type="button"
                disabled={ai.sending}
                onClick={() => ai.sendChip(reminderChip)}
                className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
              >
                {reminderChip}
              </button>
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
              <div key={item.exchange.id}>
                <AiPanelExchange
                  ai={ai}
                  dict={dict}
                  eventId={eventId}
                  eventName={eventName}
                  showSlow={showSlow}
                  exchange={item.exchange}
                  DraftCard={DraftCard}
                  ProposalCard={ProposalCard}
                  SuccessCard={SuccessCard}
                  Composer={Composer}
                />
              </div>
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
            <div className="py-6 text-center">
              <p className="text-sm leading-relaxed opacity-70">
                {isDemo
                  ? scopeLine
                  : pageKind === "home"
                    ? dict.aiJourneyHomeWhat
                    : pageKind === "new" || pageKind === "studio"
                      ? dict.aiCreateIdleLine
                      : dict.aiJourneyEventWhat}
              </p>
              <p className="mt-2 text-xs leading-relaxed opacity-50">{dict.aiJourneyNote}</p>
            </div>
          )}
          </>)}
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
          {!proposalOnScreen && !tasteMode && chips.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-2">
              {chips.map((chip, i) => (
                <button
                  key={chip}
                  type="button"
                  disabled={ai.sending}
                  onClick={() => chipKeys[i] === "aiPanelChipDesignLook"
                    ? setTasteMode(true)
                    : ai.sendChip(chip)}
                  className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                  style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
                >
                  {chip}
                </button>
              ))}
            </div>
          )}
          {!proposalOnScreen && !tasteMode && (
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
                  aria-label={dict.aiPanelSend}
                  className="btn-primary flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg disabled:opacity-40"
                >
                  ↑
                </button>
              )}
            </div>
          )}
          {/* Taste mode is deterministic — the model disclosure
              would be a false claim there, so it hides. */}
          {!tasteMode && (
            <p className="mt-2 text-center text-[11px] leading-snug opacity-50">
              {dict.aiWriteDisclosure}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
