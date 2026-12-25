"use client";

/**
 * Assistant panel — actions hook (feature-boundaries row 7; was the
 * create-flow + draft-card half of the 1,482-line provider leaf).
 * The ONE gold tap (confirmCreate, D-EC2 — idempotent replay, never
 * a second event), creation recovery, continue/retry/discard, and
 * every draft-card action. Callback bodies moved verbatim; the
 * provider closure is now the explicit `AiPanelDeps` object plus
 * the stream hook's `send`.
 */
import { useCallback } from "react";
import { csrfHeaders, hostFetch } from "@/lib/host-client";
import {
  dispatchAiPanelApprove,
  dispatchAiPanelView,
  publishAiPanelPrefill,
} from "@/lib/ai-panel-bridge";
import {
  newNoticeId,
  proposalToSlots,
  type AiPanelDeps,
} from "@/lib/ai-panel-helpers";
import type { useAiPanelStream } from "@/lib/ai-panel-stream";
import type {
  AiCreateProposal,
  AiExchange,
  AiPanelTone,
  AiPanelVariation,
} from "@/lib/ai-panel-types";

export function useAiPanelActions(
  deps: AiPanelDeps & { send: ReturnType<typeof useAiPanelStream>["send"] },
) {
  const {
    dict, router, registration, selectedEventId, pickEvent, itemsRef,
    setItems, setSending, setStreamingExchangeId, setPickEvent,
    setSelectedEventId, setInputValue, abortStream,
    setComposerExchangeId, setSuggestionDismissed, updateExchange,
    addNotice, closePanel, send,
  } = deps;

  const confirmCreate = useCallback(
    (id: string, proposal: AiCreateProposal) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current || current.exchange.confirming) return;
      updateExchange(id, { confirming: true, createError: null });
      void (async () => {
        let res: Response;
        try {
          res = await fetch("/api/ai/create", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...csrfHeaders() },
            body: JSON.stringify({ proposal, idempotencyKey: proposal.idempotencyKey }),
          });
        } catch {
          const failures = (current.exchange.createFailures ?? 0) + 1;
          updateExchange(id, {
            confirming: false,
            createFailures: failures,
            createError: dict.aiCreateCreateFailed,
          });
          return;
        }
        if (!res.ok) {
          // B5 (N19 / T-EC.7): a 401/403 at confirm means the
          // session died between proposal and tap. The proposal
          // is DISCARDED — never kept for "after you sign back
          // in", never retryable under a possibly different
          // account. The exchange shows the sign-in line (the
          // SESSION fallback: aiPanelSessionBody + [Sign in]) and
          // `retryCreate` is a no-op without a proposal.
          if (res.status === 401 || res.status === 403) {
            updateExchange(id, {
              confirming: false,
              status: "error",
              errorCode: "SESSION",
              errorAnswer: null,
              retryable: false,
              proposal: null,
              proposalPartial: null,
              createSlots: null,
              createQuestion: null,
              createChips: null,
              createError: null,
              createFailures: 0,
            });
            return;
          }
          const failures = (current.exchange.createFailures ?? 0) + 1;
          updateExchange(id, {
            confirming: false,
            createFailures: failures,
            createError: dict.aiCreateCreateFailed,
          });
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          eventId?: unknown; eventName?: unknown; date?: unknown;
          time?: unknown; place?: unknown;
        } | null;
        if (!data || typeof data.eventId !== "string" || !data.eventId ||
            typeof data.eventName !== "string" ||
            typeof data.date !== "string" || typeof data.time !== "string" ||
            (data.place !== null && typeof data.place !== "string")) {
          // Malformed 200: no "created" card with an undefined
          // event; proposal + idempotency key stay for the retry.
          const failures = (current.exchange.createFailures ?? 0) + 1;
          updateExchange(id, {
            confirming: false,
            createFailures: failures,
            createError: dict.aiCreateCreateFailed,
          });
          return;
        }
        updateExchange(id, {
          confirming: false,
          status: "created",
          createdEvent: {
            id: data.eventId as string,
            name: data.eventName as string,
            date: data.date as string,
            time: data.time as string,
            place: data.place as string | null,
          },
          createdDismissed: false,
          createFailures: 0,
          createError: null,
        });
      })();
    },
    [dict, updateExchange],
  );

  const retryCreate = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current?.exchange.proposal) return;
      // Same card values, same idempotency key — the route replays
      // rather than creating twice.
      confirmCreate(id, current.exchange.proposal);
    },
    [confirmCreate],
  );

  /** "Not yet": the card dismisses, a quiet record stays, the
   * collected slots stay in-session (saying "create it" later
   * returns the card without re-asking). Nothing is created,
   * nothing is stored, no event id exists. */
  const notYetCreate = useCallback(
    (id: string, proposal: AiCreateProposal | null) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
      if (current.exchange.status === "streaming") {
        // Walking away mid-stream cancels it — and leaves no
        // partial behind (the skeleton is not a proposal).
        abortStream("stop");
        setSending(false);
        setStreamingExchangeId(null);
      }
      updateExchange(id, {
        status: "done",
        text: dict.aiCreateNotCreated,
        proposal: null,
        proposalPartial: null,
        createQuestion: null,
        createChips: null,
        createSlots: proposal
          ? proposalToSlots(proposal)
          : (current.exchange.createSlots ?? {}),
      });
    },
    [dict, abortStream, updateExchange],
  );

  /** Start over: all slots clear, back to "What are you
   * planning?" — the first question, asked client-side with no
   * server call (the question text is a dict key). */
  const startOverCreate = useCallback(
    (id: string) => {
      updateExchange(id, {
        status: "done",
        text: "",
        proposal: null,
        proposalPartial: null,
        createQuestion: { text: dict.aiCreateAskWhat, slot: "name" },
        createChips: null,
        createSummary: null,
        createSlots: {},
        createError: null,
        createFailures: 0,
      });
    },
    [dict, updateExchange],
  );

  /** The manual path (CARD-DESIGN §5.8): the collected slots are
   * published as a one-shot prefill and the form opens with them
   * — the host never starts from zero. The guest estimate is
   * dropped at the handoff (the form has no guest-count field). */
  const createManually = useCallback(
    (id: string, proposal: AiCreateProposal) => {
      publishAiPanelPrefill({
        name: proposal.name,
        date: proposal.date,
        venueId: proposal.venueId,
        venueName: proposal.venueName,
        noHall: proposal.venueId === null,
        mealOptions: proposal.meals === "none" ? [] : proposal.mealNames,
        mealOptionsAr: proposal.meals === "none" ? [] : proposal.mealNamesAr,
        linkMode: proposal.linkMode,
        doorMode: proposal.doorMode,
        eventType: proposal.eventType,
      });
      closePanel();
      router.push("/events/new");
    },
    [closePanel, router],
  );

  const dismissCreated = useCallback(
    (id: string) => {
      updateExchange(id, { createdDismissed: true });
    },
    [updateExchange],
  );

  /** "Draft the invitation": stays in the panel, opens the
   * writing flow for the event that now exists (the invitation
   * chip, narrowed to the new event). */
  const draftInviteForCreated = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      const eventId = current?.exchange.createdEvent?.id;
      if (!eventId) return;
      send(dict.aiPanelChipHomeInvitation, undefined, { eventIdOverride: eventId });
    },
    [dict, send],
  );


  const continueExchange = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
      if (current.exchange.creating) {
        // A stopped creation partial continues with a NEW model
        // call from the kept slots (D-SH3: new claim, new budget
        // count). The landed rows stay on screen; new rows append.
        send(current.exchange.question, undefined, {
          exchangeId: id,
          createSlots: current.exchange.createSlots ?? {},
          lastQuestion: current.exchange.createQuestion?.slot,
        });
        return;
      }
      const kind = current.exchange.draft?.kind ?? current.exchange.kind ?? "invitation";
      // Continue = a NEW model call from the kept partial (D-SH3:
      // new rate-limit claim, new budget count). The kept text stays
      // on screen; new deltas append to it.
      send(current.exchange.question, { kind, continueFrom: current.exchange.text }, { exchangeId: id, append: true });
    },
    [send],
  );

  const discardPartial = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
      if (current.exchange.creating) {
        // The half-rendered card goes; the last question returns
        // with the summary intact — the collected slots are not
        // lost, only the partial card.
        updateExchange(id, {
          status: "done",
          text: "",
          draft: null,
          proposal: null,
          proposalPartial: null,
        });
        return;
      }
      updateExchange(id, { status: "done", text: "", draft: null });
    },
    [updateExchange],
  );

  const retryExchange = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
      // Retry reuses the same exchange (the question stays in
      // place, one tap, never re-typed) with the same brief.
      updateExchange(id, { status: "streaming", text: "", validated: false, errorCode: null, errorAnswer: null, streamStartedAt: Date.now() });
      send(current.exchange.question, undefined, { exchangeId: id });
    },
    [send, updateExchange],
  );

  // --- draft-card actions ---------------------------------------------------
  const editDraft = useCallback(
    (id: string, text: string) => {
      setItems((prev) =>
        prev.map((it) =>
          it.type === "exchange" && it.exchange.id === id && it.exchange.draft
            ? { type: "exchange", exchange: { ...it.exchange, text, draft: { ...it.exchange.draft, text, edited: true } } }
            : it,
        ),
      );
    },
    [],
  );

  const variationSend = useCallback(
    (id: string, variation: AiPanelVariation) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
      send(current.exchange.question, variation, { exchangeId: id });
    },
    [send],
  );

  const toneDraft = useCallback(
    (id: string, tone: AiPanelTone) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current?.exchange.draft) return;
      variationSend(id, { kind: current.exchange.draft.kind, tone });
    },
    [variationSend],
  );

  const shorterLonger = useCallback(
    (id: string, hint: "shorter" | "longer") => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current?.exchange.draft) return;
      variationSend(id, { kind: current.exchange.draft.kind, lengthHint: hint });
    },
    [variationSend],
  );

  const tryAnother = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current?.exchange.draft) return;
      variationSend(id, { kind: current.exchange.draft.kind, regenerate: true });
    },
    [variationSend],
  );

  const approveDraft = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      const draft = current?.exchange.draft;
      if (!current || !draft) return;
      const kind = draft.kind;
      const text = draft.text;
      const eventId = registration?.eventId ?? selectedEventId ?? null;
      if (kind === "note") {
        // A team note has no guest-facing field: clipboard (D-SH12).
        void navigator.clipboard?.writeText(text).then(() => {
          updateExchange(id, { draft: { ...draft, landed: "note" } });
        });
        return;
      }
      if (kind === "reminder") {
        // The composer opens in-panel for the selected guest.
        updateExchange(id, { draft: { ...draft, landed: "reminder" } });
        setComposerExchangeId(id);
        return;
      }
      // Invitation / thank-you: the form owns the landing (the
      // normal save flow) on /events/new, settings and duplicate —
      // those pages register a bridge handler. Every other event
      // page (/home, dashboard, guests) has NO invite-text form, so
      // the panel PATCHes the event directly with the same payload
      // the form sends (inviteText + aiApproved, audited by the
      // route). Browser verification caught the gap: on the
      // dashboard "Use this text" did nothing — no handler was
      // registered and the old fallback only covered /home (D-B8).
      const landed =
        kind === "invitation"
          ? "invite"
          : kind === "story"
            ? "story"
            : kind === "programme"
              ? "programme"
              : "thankYou";
      if (dispatchAiPanelApprove(kind, text)) {
        updateExchange(id, { draft: { ...draft, landed } });
        return;
      }
      // Slice C: a story/programme with no editor field on this
      // page must never fall into the invite text — clipboard, the
      // team-note precedent, so the host pastes it where it belongs.
      if (kind === "story" || kind === "programme") {
        void navigator.clipboard?.writeText(text).then(() => {
          updateExchange(id, { draft: { ...draft, landed: "note" } });
        });
        return;
      }
      if (eventId) {
        void hostFetch(`/api/events/${eventId}`, eventId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...csrfHeaders() },
          body: JSON.stringify({ inviteText: text, aiApproved: true }),
        }).then(async (res) => {
          const d = await res.json().catch(() => null) as
            { event?: unknown } | null;
          if (res.ok && d?.event && typeof d.event === "object") {
            updateExchange(id, { draft: { ...draft, landed } });
          }
        }).catch(() => { /* card stays open for the retry */ });
        return;
      }
      // No handler and no direct path (preview scope, no event
      // yet): leave the card open (the host can copy the text
      // himself — the approve button stays enabled for a retry).
    },
    [registration, selectedEventId, updateExchange],
  );

  const dismissDraft = useCallback(
    (id: string) => {
      setItems((prev) =>
        prev.map((it) =>
          it.type === "exchange" && it.exchange.id === id && it.exchange.draft
            ? { type: "exchange", exchange: { ...it.exchange, draft: { ...it.exchange.draft, dismissed: true } } }
            : it,
        ),
      );
    },
    [],
  );

  const startOver = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
      // Back to the brief: the draft clears and the original
      // question returns to the input for editing + resending.
      setInputValue(current.exchange.question);
      updateExchange(id, { draft: null, text: "" });
    },
    [updateExchange],
  );

  const restoreVariant = useCallback(
    (id: string, n: number) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.type !== "exchange" || it.exchange.id !== id || !it.exchange.draft) return it;
          const d = it.exchange.draft;
          const target = d.variants.find((v) => v.n === n);
          if (!target) return it;
          const variants = [
            ...d.variants.filter((v) => v.n !== n),
            ...(d.text ? [{ n: (d.variants.at(-1)?.n ?? 0) + 1, text: d.text }] : []),
          ].slice(-2);
          return {
            type: "exchange",
            exchange: {
              ...it.exchange,
              text: target.text,
              draft: { ...d, text: target.text, edited: false, variants },
            },
          };
        }),
      );
    },
    [],
  );

  const copyNote = useCallback(
    (id: string) => {
      approveDraft(id);
    },
    [approveDraft],
  );

  const viewDraft = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      const kind = current?.exchange.draft?.kind;
      if (!kind) return;
      // The reminder's View opens the composer; anything else
      // closes the panel and focuses the field (the form's view
      // handler). On a form-less page (dashboard, guests, /home)
      // there is no field to focus: the field lives in Settings,
      // so View navigates there (D-B8 — the dashboard's "View"
      // closed the panel and went nowhere before this).
      if (kind === "reminder") {
        setComposerExchangeId(id);
        return;
      }
      closePanel();
      if (!dispatchAiPanelView(kind)) {
        const eventId = registration?.eventId ?? selectedEventId ?? null;
        if (eventId) router.push(`/events/${eventId}/settings`);
      }
    },
    [closePanel, registration, selectedEventId, router],
  );

  const pickEventCard = useCallback(
    (eventId: string) => {
      setSelectedEventId(eventId);
      const pending = pickEvent;
      setPickEvent(null);
      if (pending) {
        // The request now narrows to the picked event's scope. The
        // event id rides in the call itself — the state update above
        // has not landed yet, so the send closure must not read it.
        send(pending.message, pending.variation, { eventIdOverride: eventId });
      }
    },
    [pickEvent, send],
  );

  const dismissSuggestion = useCallback(() => {
    setSuggestionDismissed(true);
  }, []);

  const openComposer = useCallback((exchangeId: string) => {
    setComposerExchangeId(exchangeId);
  }, []);
  const closeComposer = useCallback(() => {
    setComposerExchangeId(null);
  }, []);


  return {
    confirmCreate, retryCreate, notYetCreate, startOverCreate,
    createManually, dismissCreated, draftInviteForCreated,
    continueExchange, discardPartial, retryExchange, editDraft,
    toneDraft, shorterLonger, tryAnother, approveDraft, dismissDraft,
    startOver, restoreVariant, copyNote, viewDraft, pickEventCard,
    dismissSuggestion, openComposer, closeComposer,
  };
}
