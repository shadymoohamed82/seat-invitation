"use client";

/**
 * Assistant panel — stream hook (feature-boundaries row 7; was the
 * send half of the 1,482-line provider leaf). Owns sending one
 * message and reading the typed SSE frames back into the exchange
 * list, the creation chip taps, and Stop (partial kept, labelled —
 * D-AS3). Callback bodies moved verbatim; the provider closure is
 * now the explicit `AiPanelDeps` object.
 */
import { useCallback } from "react";
import { csrfHeaders, hostFetch } from "@/lib/host-client";
import { getAiPanelPreviewFacts } from "@/lib/ai-panel-bridge";
import { readChatFrames, type AiPanelFrame } from "@/lib/ai-chat-frames";
import {
  CLIENT_WATCHDOG_MS,
  emptyDraft,
  isBareAffirmation,
  kindForMessage,
  newExchangeId,
  type AiPanelDeps,
} from "@/lib/ai-panel-helpers";
import type {
  AiCreateChip,
  AiCreateSlots,
  AiExchange,
  AiPanelVariation,
} from "@/lib/ai-panel-types";

export function useAiPanelStream(deps: AiPanelDeps) {
  const {
    dict, lang, router, registration, panelContext, selectedEventId,
    streamingExchangeId, itemsRef, abortRef, stopReasonRef,
    watchdogFiredRef, lastFrameAtRef, setItems, setSending,
    setStreamingExchangeId,
    setPickEvent, updateExchange, addExchange, abortStream, closePanel,
  } = deps;

  const send = useCallback(
    (
      message: string,
      variation?: AiPanelVariation,
      opts?: {
        exchangeId?: string;
        append?: boolean;
        eventIdOverride?: string;
        /** Creation continuation: the prior slots for this turn. */
        createSlots?: AiCreateSlots;
        /** Creation-question chip tap: applied deterministically. */
        chipValue?: { slot: string; value: string | number | null };
        /** The slot the last creation question asked. */
        lastQuestion?: string;
      },
    ) => {
      const trimmed = message.trim();
      // Never send from a surface the server said has no AI
      // capability (deputy/door/stale context — W2-10).
      if (!trimmed || !registration || !panelContext?.visible) return;
      const eventId = opts?.eventIdOverride ?? registration.eventId ?? selectedEventId ?? null;
      const pageKind = registration.pageKind;

      // /home, chip tap, no event yet: ask which event (no server call).
      if (pageKind === "home" && !eventId && !opts?.exchangeId) {
        const chipKinds = [dict.aiPanelChipHomeInvitation];
        if (chipKinds.includes(trimmed)) {
          setPickEvent({ message: trimmed, variation });
          return;
        }
      }

      // -- Event creation entry (D-EC1). The "Create my event"
      // chip starts a creation exchange in the panel (home / new);
      // on an event page it funnels to /events/new instead — the
      // server refuses creation from an event scope (R-GOTO-NEW),
      // so the client never sends it there.
      const isCreateChip =
        trimmed === dict.aiCreateChipCreateEvent ||
        trimmed === dict.aiCreateChipCreateAnother;
      if (isCreateChip && !opts?.exchangeId && opts?.chipValue === undefined) {
        if (
          trimmed === dict.aiCreateChipCreateAnother &&
          (pageKind === "dashboard" || pageKind === "guests" || pageKind === "settings" || pageKind === "duplicate")
        ) {
          closePanel();
          router.push("/events/new");
          return;
        }
      }
      // A message continues a creation session when the latest
      // exchange is one (slots ride as the prior) — unless it is
      // a writing chip, which starts a writing exchange instead.
      const lastExchange = [...itemsRef.current]
        .reverse()
        .find((i) => i.type === "exchange") as
        | { type: "exchange"; exchange: AiExchange }
        | undefined;
      const isWritingChip = [
        dict.aiPanelChipHomeInvitation,
        dict.aiPanelChipDashReminder,
        dict.aiPanelChipNewInvitation,
        dict.aiPanelChipNewVenue,
        dict.aiPanelChipNewDressCode,
        dict.aiPanelChipSettingsThankYou,
        dict.aiPanelChipSettingsDoorNote,
        dict.aiPanelChipSettingsInvitation,
        dict.aiPanelChipGuestsReminder,
        dict.aiPanelChipEditorStory,
        dict.aiPanelChipEditorStoryRewrite,
        dict.aiPanelChipEditorProgramme,
        dict.aiPanelChipEditorProgrammeImprove,
      ].includes(trimmed);
      const continuesCreation =
        !isWritingChip &&
        (isCreateChip ||
          opts?.chipValue !== undefined ||
          (lastExchange?.exchange.creating === true &&
            lastExchange.exchange.status !== "created"));
      const priorSlots: AiCreateSlots | undefined = continuesCreation
        ? (opts?.createSlots ?? lastExchange?.exchange.createSlots ?? {})
        : undefined;
      // A bare "yes" while a proposal is on screen never creates
      // (D-EC2): answer with the tap-to-create line, card intact.
      if (
        continuesCreation &&
        isBareAffirmation(trimmed) &&
        lastExchange?.exchange.proposal &&
        lastExchange.exchange.status === "done"
      ) {
        updateExchange(lastExchange.exchange.id, {
          text: dict.aiCreateTapToCreate,
        });
        return;
      }

      const isVariation = Boolean(opts?.exchangeId);
      let exchangeId = opts?.exchangeId;
      if (!exchangeId) {
        const exchange: AiExchange = {
          id: newExchangeId(),
          question: trimmed,
          kind: variation?.kind ?? kindForMessage(dict, trimmed, pageKind),
          status: "streaming",
          text: "",
          validated: false,
          draft: null,
          refusalCode: null,
          refusalAnswer: null,
          errorCode: null,
          errorAnswer: null,
          retryable: false,
          failures: 0,
          streamStartedAt: Date.now(),
          ...(continuesCreation
            ? {
                creating: true,
                createSlots: priorSlots ?? {},
                createQuestion: null,
                createChips: null,
                createSummary: null,
                proposal: null,
                proposalPartial: null,
                createVenues: null,
                createdEvent: null,
                createdDismissed: false,
                createFailures: 0,
                createError: null,
              }
            : {}),
        };
        addExchange(exchange);
        exchangeId = exchange.id;
      } else {
        // A variation re-runs from the original brief: the current
        // draft moves to the collapsed variants before the new
        // stream starts, so it is never lost.
        const existing = itemsRef.current.find(
          (i) => i.type === "exchange" && i.exchange.id === exchangeId,
        ) as { type: "exchange"; exchange: AiExchange } | undefined;
        const current = existing?.exchange;
        if (current?.draft && !opts?.append) {
          const old = current.draft;
          const variants = [...old.variants];
          if (old.text) {
            variants.push({ n: (variants.at(-1)?.n ?? 0) + 1, text: old.text });
          }
          const kept = variants.slice(-2);
          updateExchange(exchangeId, {
            status: "streaming",
            text: "",
            validated: false,
            streamStartedAt: Date.now(),
            waitingHint: variation?.lengthHint ?? null,
            refusalCode: null,
            refusalAnswer: null,
            draft: {
              ...emptyDraft(old.kind, variation?.tone ?? old.tone),
              variants: kept,
              variantLimitShown: variants.length > 2,
            },
          });
        } else {
          updateExchange(exchangeId, {
            status: "streaming",
            validated: false,
            streamStartedAt: Date.now(),
            waitingHint: variation?.lengthHint ?? null,
            // B4 — a new turn starts fresh: an R-CF note from the
            // previous turn must not linger on the next card.
            refusalCode: null,
            refusalAnswer: null,
          });
        }
      }

      const targetId = exchangeId;
      const facts = pageKind === "new" || pageKind === "studio" ? getAiPanelPreviewFacts() : null;
      const body: Record<string, unknown> = {
        capability: "writing",
        message: trimmed,
        // Studio is a client pageKind (S4); the wire scope is the
        // existing preview scope — no new API shape.
        pageKind: pageKind === "studio" ? "new" : pageKind,
        language: lang,
        ...(eventId ? { eventId } : {}),
        ...(facts ? { facts: { name: facts.name, date: facts.date, venueName: facts.venueName ?? undefined, mealOptions: facts.mealOptions } } : {}),
        ...(variation ? { variation } : {}),
        ...(continuesCreation
          ? {
              createSlots: priorSlots ?? {},
              ...(opts?.chipValue !== undefined ? { chipValue: opts.chipValue } : {}),
              ...(opts?.lastQuestion ? { lastQuestion: opts.lastQuestion } : {}),
            }
          : {}),
      };

      const controller = new AbortController();
      abortRef.current = controller;
      stopReasonRef.current = null;
      watchdogFiredRef.current = false;
      lastFrameAtRef.current = Date.now();
      setSending(true);
      setStreamingExchangeId(targetId);
      const watchdog = setTimeout(() => {
        stopReasonRef.current = "watchdog";
        watchdogFiredRef.current = true;
        controller.abort();
      }, CLIENT_WATCHDOG_MS);

      const finishSending = (): void => {
        clearTimeout(watchdog);
        setSending(false);
        setStreamingExchangeId(null);
        abortRef.current = null;
      };

      const failExchange = (
        code: "R-MODEL" | "TIMEOUT" | "R-QUOTA" | "BUSY" | "NO_KEY" | "SESSION" | "OFFLINE",
        answer: string | null,
      ): void => {
        const current = itemsRef.current.find(
          (i) => i.type === "exchange" && i.exchange.id === targetId,
        ) as { type: "exchange"; exchange: AiExchange } | undefined;
        const partialText = current?.exchange.text ?? "";
        // "Try again" is offered once per transient failure; a
        // second consecutive failure shows the manual path instead.
        const failures = (current?.exchange.failures ?? 0) + 1;
        const retryable =
          (code === "BUSY" || code === "TIMEOUT" || code === "R-MODEL") && failures < 2;
        if (current?.exchange.creating) {
          // Creation failure (CARD-DESIGN §5): the card/skeleton
          // state is the panel's, not a draft card's. Rows that
          // landed stay as a labelled partial (Continue/Discard);
          // nothing landed is a plain error with the manual path.
          // A safety failure never leaves a partial behind — the
          // server replaced it with a refusal frame already.
          if (current.exchange.proposalPartial) {
            updateExchange(targetId, {
              status: "partial",
              errorCode: code,
              errorAnswer: answer,
              retryable,
              failures,
            });
          } else {
            updateExchange(targetId, {
              status: "error",
              errorCode: code,
              errorAnswer: answer,
              retryable,
              failures,
            });
          }
          return;
        }
        if (partialText) {
          // A partial arrived: keep it, labelled, with Continue
          // (UX-NOTES §8.8) — except a safety failure, which the
          // server already replaced with a refusal frame.
          updateExchange(targetId, {
            status: "partial",
            errorCode: code,
            errorAnswer: answer,
            retryable,
            failures,
            draft: current?.exchange.draft
              ? { ...current.exchange.draft, partial: true, text: partialText }
              : current?.exchange.kind
                ? { ...emptyDraft(current.exchange.kind, "warm"), text: partialText, partial: true }
                : null,
          });
        } else {
          updateExchange(targetId, {
            status: "error",
            errorCode: code,
            errorAnswer: answer,
            retryable,
            failures,
          });
        }
      };

      void (async () => {
        let res: Response;
        try {
          const init: RequestInit = {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(eventId ? {} : csrfHeaders()) },
            body: JSON.stringify(body),
            signal: controller.signal,
          };
          res = eventId
            ? await hostFetch("/api/ai/chat", eventId, init)
            : await fetch("/api/ai/chat", init);
        } catch (err) {
          clearTimeout(watchdog);
          if (stopReasonRef.current) {
            // Stop / close / scope / watchdog — the exchange was
            // already handled by that path.
            finishSending();
            return;
          }
          if (!navigator.onLine) {
            failExchange("OFFLINE", null);
          } else {
            failExchange("R-MODEL", null);
          }
          finishSending();
          return;
        }

        if (!res.ok) {
          clearTimeout(watchdog);
          if (stopReasonRef.current) {
            finishSending();
            return;
          }
          if (res.status === 429) failExchange("R-QUOTA", null);
          else if (res.status === 503) failExchange("NO_KEY", null);
          else if (res.status === 403) failExchange("SESSION", null);
          else failExchange("R-MODEL", null);
          finishSending();
          return;
        }

        try {
          await readChatFrames(res, controller.signal, (frame: AiPanelFrame) => {
            lastFrameAtRef.current = Date.now();
            if (frame.type === "progress") return;
            if (frame.type === "proposal-row") {
              // A validated row landed: the skeleton fills in
              // top-to-bottom, never reflows (CARD-DESIGN §3).
              updateExchange(targetId, { proposalPartial: frame.proposal });
              return;
            }
            if (frame.type === "text-delta") {
              setItems((prev) =>
                prev.map((it) =>
                  it.type === "exchange" && it.exchange.id === targetId
                    ? {
                        type: "exchange",
                        exchange: {
                          ...it.exchange,
                          text: it.exchange.text + frame.text,
                          // The draft card renders draft.text, so
                          // the live text is synced into the draft
                          // as it streams.
                          draft: it.exchange.draft
                            ? { ...it.exchange.draft, text: it.exchange.text + frame.text }
                            : it.exchange.draft,
                        },
                      }
                    : it,
                ),
              );
              return;
            }
            if (frame.type === "done") {
              if (frame.answerKind === "create-question") {
                // One question at a time, with the running summary
                // and tappable answers (D-EC1). The slots ride on
                // the exchange as the prior for the next turn.
                updateExchange(targetId, {
                  status: "done",
                  text: frame.question?.text ?? "",
                  validated: true,
                  degraded: frame.degraded,
                  creating: true,
                  createSlots: frame.slots ?? null,
                  createQuestion: frame.question ?? null,
                  createChips: frame.chips ?? null,
                  createSummary: frame.summary ?? null,
                  createVenues: frame.venues ?? null,
                  proposal: null,
                  proposalPartial: null,
                });
                return;
              }
              if (frame.answerKind === "create-proposal") {
                // The validated proposal card (D-EC1): Confirm
                // renders only now, never while streaming.
                updateExchange(targetId, {
                  status: "done",
                  text: "",
                  validated: true,
                  degraded: frame.degraded,
                  creating: true,
                  createSlots: frame.slots ?? null,
                  createSummary: frame.summary ?? null,
                  createVenues: frame.venues ?? null,
                  proposal: frame.proposal ?? null,
                  proposalPartial: null,
                  createQuestion: null,
                  createChips: null,
                });
                return;
              }
              if (frame.answerKind === "create-note") {
                // A plain creation answer (e.g. no past lookup):
                // slots kept, no card, no question.
                updateExchange(targetId, {
                  status: "done",
                  text: frame.text ?? "",
                  validated: true,
                  degraded: frame.degraded,
                  creating: true,
                  createSlots: frame.slots ?? null,
                  createSummary: frame.summary ?? null,
                  proposal: null,
                  proposalPartial: null,
                  createQuestion: null,
                  createChips: null,
                });
                return;
              }
              if (frame.answerKind === "query") {
                // Stage 3 counted answer: plain text + source lines
                // already in the deltas; no draft card, no approve.
                updateExchange(targetId, {
                  status: "done",
                  ...(frame.text ? { text: frame.text } : {}),
                  validated: true,
                  degraded: frame.degraded,
                  draft: null,
                });
              } else if (frame.answerKind === "notYet") {
                updateExchange(targetId, {
                  status: "notYet",
                  validated: true,
                  degraded: frame.degraded,
                });
              } else {
                const current = itemsRef.current.find(
                  (i) => i.type === "exchange" && i.exchange.id === targetId,
                ) as { type: "exchange"; exchange: AiExchange } | undefined;
                const kind = frame.kind ?? current?.exchange.kind ?? "invitation";
                const text = frame.text ?? current?.exchange.text ?? "";
                const prevDraft = current?.exchange.draft;
                updateExchange(targetId, {
                  status: "done",
                  text,
                  validated: true,
                  kind,
                  degraded: frame.degraded,
                  refusalCode: frame.refusalCode ?? null,
                  refusalAnswer: frame.refusalAnswer ?? null,
                  waitingHint: null,
                  draft: {
                    ...(prevDraft ?? emptyDraft(kind, variation?.tone ?? "warm")),
                    kind,
                    text,
                    validated: true,
                    partial: false,
                    tone: variation?.tone ?? prevDraft?.tone ?? "warm",
                  },
                });
              }
              return;
            }
            if (frame.type === "refusal") {
              if (frame.refusalCode === "PICK_EVENT") {
                updateExchange(targetId, { status: "pickEvent", refusalCode: "PICK_EVENT", refusalAnswer: frame.answer });
                setPickEvent({ message: trimmed, variation });
              } else {
                updateExchange(targetId, {
                  status: "refusal",
                  refusalCode: frame.refusalCode,
                  refusalAnswer: frame.answer,
                  text: frame.answer,
                });
              }
              return;
            }
            if (frame.type === "error") {
              failExchange(frame.code, frame.answer || null);
              return;
            }
          });
        } catch (err) {
          clearTimeout(watchdog);
          if (stopReasonRef.current === "watchdog" || watchdogFiredRef.current) {
            failExchange("TIMEOUT", null);
          } else if (stopReasonRef.current) {
            // Stop / close / scope — already handled.
          } else if (err instanceof Error && err.name === "AbortError") {
            failExchange("R-MODEL", null);
          } else {
            failExchange("R-MODEL", null);
          }
          finishSending();
          return;
        }
        clearTimeout(watchdog);
        finishSending();
      })();
    },
    [registration, panelContext, selectedEventId, lang, dict, addExchange, updateExchange, kindForMessage, closePanel, router],
  );

  const sendChip = useCallback(
    (chipText: string) => {
      send(chipText);
    },
    [send],
  );

  // -- Event creation actions (D-EC1–D-EC10) ------------------------

  /** A creation-question chip tap: the label is the question text,
   * the value is the slot assignment the server applies
   * deterministically (no model call). */
  const sendCreateChip = useCallback(
    (id: string, chip: AiCreateChip) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
      updateExchange(id, { status: "streaming", text: "", streamStartedAt: Date.now() });
      send(chip.label, undefined, {
        exchangeId: id,
        createSlots: current.exchange.createSlots ?? {},
        chipValue: chip.value,
        lastQuestion: current.exchange.createQuestion?.slot,
      });
    },
    [send, updateExchange],
  );

  /** The ONE gold tap (D-EC2): POST /api/ai/create with the
   * proposal's server-minted idempotency key. A double tap — or
   * a retry after a dropped response — replays the SAME event
   * (the route returns 200), never a second one. */

  const stop = useCallback(() => {
    if (!streamingExchangeId) return;
    // A stopped stream keeps its partial, labelled (D-AS3).
    const current = itemsRef.current.find(
      (i) => i.type === "exchange" && i.exchange.id === streamingExchangeId,
    ) as { type: "exchange"; exchange: AiExchange } | undefined;
    abortStream("stop");
    if (current) {
      const text = current.exchange.text;
      updateExchange(streamingExchangeId, {
        status: "stopped",
        draft: current.exchange.draft
          ? { ...current.exchange.draft, partial: true, text }
          : current.exchange.kind
            ? { ...emptyDraft(current.exchange.kind, "warm"), text, partial: true }
            : null,
      });
    }
    setSending(false);
    setStreamingExchangeId(null);
  }, [streamingExchangeId, abortStream, updateExchange]);


  return { send, sendChip, sendCreateChip, stop };
}
