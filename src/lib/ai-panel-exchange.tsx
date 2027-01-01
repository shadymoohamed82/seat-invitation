"use client";

/**
 * Assistant panel — one exchange's rendering (row 7; was the
 * render half of the 969-line panel leaf). Writing + creation
 * exchanges and the pick-event card; cards arrive injected (D-B7).
 * Render bodies moved verbatim from the panel.
 */
import type { ComponentType } from "react";
import { useRouter } from "next/navigation";
import type { Dict } from "@/lib/i18n-core";
import { dispatchAiPanelView } from "@/lib/ai-panel-bridge";
import type { AiAssistantContextValue } from "@/lib/ai-panel-context";
import type {
  AiCreateCreatedEvent,
  AiDraftCardProps,
  AiExchange,
  AiProposalCardProps,
  AiReminderComposerProps,
} from "@/lib/ai-panel-types";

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
  const byKind: Record<string, string> = {
    reminder: dict.aiPanelLoadingReminder,
    "thank-you": dict.aiPanelLoadingThankYou,
    note: dict.aiPanelLoadingNote,
    story: dict.aiPanelLoadingStory,
    programme: dict.aiPanelLoadingProgramme,
  };
  return byKind[exchange.kind ?? ""] ?? dict.aiWriteLoadingDraft;
}

export function AiPanelExchange({
  ai,
  dict,
  eventId,
  eventName,
  showSlow,
  exchange,
  DraftCard,
  ProposalCard,
  SuccessCard,
  Composer,
}: {
  ai: AiAssistantContextValue;
  dict: Dict;
  eventId: string | null;
  eventName: string;
  showSlow: boolean;
  exchange: AiExchange;
  DraftCard: ComponentType<AiDraftCardProps>;
  ProposalCard: ComponentType<AiProposalCardProps>;
  SuccessCard: ComponentType<{
    created: AiCreateCreatedEvent;
    onViewDashboard: () => void;
    onAddGuests: () => void;
    onDraftInvite: () => void;
    onDismiss: () => void;
  }>;
  Composer: ComponentType<AiReminderComposerProps>;
}) {
  const router = useRouter();
  const registration = ai.registration;
  const writeMyself = (exchange: AiExchange): void => {
    // Closes the panel and focuses the message field (invitation /
    // thank-you); a reminder's manual path is the guest list and
    // the dashboard's own Remind buttons, so it just closes.
    ai.closePanel();
    if (exchange.kind && exchange.kind !== "reminder" && exchange.kind !== "note") {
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
          <button type="button" onClick={ai.goSignIn} className="btn-primary mt-3 rounded-full px-4 py-2 text-sm font-semibold">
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
            <button type="button" onClick={ai.goSignIn} className="btn-primary mt-3 rounded-full px-4 py-2 text-sm font-semibold">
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
              <button type="button" onClick={() => ai.continueExchange(exchange.id)} className="btn-primary rounded-full px-4 py-2 text-sm font-semibold">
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
              <button type="button" onClick={() => ai.continueExchange(exchange.id)} className="btn-primary rounded-full px-4 py-2 text-sm font-semibold">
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
}
