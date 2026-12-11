/**
 * Assistant panel — provider (proposal §4, D-SH5).
 *
 * The provider lives in the root layout (inside LanguageProvider)
 * and owns the assistant state. It renders NO chrome itself: the
 * icon + panel are rendered by the shell in the feature's
 * `index.tsx` (the composition root), which injects the panel's
 * sub-components — the boundary checker (R2/R6) forbids leaves
 * importing each other, so the provider cannot import the icon or
 * the panel. The context object + hook live in shared code
 * (`src/lib/ai-panel-context.ts`); the types in
 * `src/lib/ai-panel-types.ts`. Per-page registration components
 * (mounted from a page under `src/app/` only) tell it the page kind
 * and event; the icon renders only where a host page registered
 * AND the server said the caller may see it (`GET
 * /api/ai/panel-context`) — never guest / door / check-in /
 * deputy / signed-out.
 *
 * State is in-session only, keyed by scope identity (D-SH5): a
 * different event clears the list with `scopeChanged` and aborts
 * the in-flight stream (its partial is discarded — it belongs to
 * the old event); the same event across pages keeps the list with
 * a `movedTo` divider. Navigation never sends anything.
 *
 * The client watchdog is 35 s absolute from send (D-SH2); the
 * server's outer bound is 30 s. On return to a visible tab, a
 * stream with no token for >15 s is treated as timed out.
 */
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { csrfHeaders, hostFetch } from "@/lib/host-client";
import {
  dispatchAiPanelApprove,
  dispatchAiPanelView,
  getAiPanelPreviewFacts,
} from "@/lib/ai-panel-bridge";
import { readChatFrames, type AiPanelFrame } from "@/lib/ai-chat-frames";
import { AiAssistantContext, type AiAssistantContextValue } from "@/lib/ai-panel-context";
import type {
  AiDraftCardData,
  AiExchange,
  AiIconState,
  AiListItem,
  AiListNotice,
  AiPageKind,
  AiPanelContext,
  AiPanelKind,
  AiPanelRegistration,
  AiPanelTone,
  AiPanelVariation,
} from "@/lib/ai-panel-types";

const MAX_EXCHANGES = 20;
const CLIENT_WATCHDOG_MS = 35_000;
const VISIBILITY_STALL_MS = 15_000;
const SUGGESTION_DOT_MS = 30_000;

let exchangeCounter = 0;
let noticeCounter = 0;

function newExchangeId(): string {
  exchangeCounter += 1;
  return `ex-${Date.now().toString(36)}-${exchangeCounter}`;
}
function newNoticeId(): string {
  noticeCounter += 1;
  return `nt-${Date.now().toString(36)}-${noticeCounter}`;
}


function emptyDraft(kind: AiPanelKind, tone: AiPanelTone): AiDraftCardData {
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

export function AiAssistantProvider({ children }: { children: ReactNode }) {
  const { dict, lang } = useLang();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AiListItem[]>([]);
  const [registration, setRegistrationState] = useState<AiPanelRegistration | null>(null);
  const [panelContext, setPanelContextState] = useState<AiPanelContext | null>(null);
  const [sending, setSending] = useState(false);
  const [streamingExchangeId, setStreamingExchangeId] = useState<string | null>(null);
  const [suggestionDismissed, setSuggestionDismissed] = useState(false);
  const [hasOpenedWithSuggestion, setHasOpenedWithSuggestion] = useState(false);
  const [dotExpired, setDotExpired] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [composerExchangeId, setComposerExchangeId] = useState<string | null>(null);
  const [pickEvent, setPickEvent] = useState<{ message: string; variation?: AiPanelVariation } | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const iconRef = useRef<HTMLButtonElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stopReasonRef = useRef<"stop" | "close" | "scope" | "watchdog" | null>(null);
  const watchdogFiredRef = useRef(false);
  const lastFrameAtRef = useRef(0);
  const scopeKeyRef = useRef<string | null>(null);
  const suggestedAtRef = useRef<number | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const suggestion = useMemo(() => {
    const awaiting = panelContext?.awaiting ?? 0;
    const daysToGo = panelContext?.daysToGo;
    if (!panelContext?.visible || awaiting <= 0 || daysToGo == null || daysToGo < 0) return null;
    return { awaiting, daysToGo };
  }, [panelContext]);

  // The suggestion dot clears on first open, after 30 s, or when
  // the suggestion stops being true (UX-NOTES §1).
  useEffect(() => {
    if (!suggestion) {
      suggestedAtRef.current = null;
      return;
    }
    if (suggestedAtRef.current === null) {
      suggestedAtRef.current = Date.now();
      setDotExpired(false);
      const t = setTimeout(() => setDotExpired(true), SUGGESTION_DOT_MS);
      return () => clearTimeout(t);
    }
  }, [suggestion]);
  const dotVisible = Boolean(
    suggestion && !open && !suggestionDismissed && !hasOpenedWithSuggestion && !dotExpired && !offline,
  );

  const iconState: AiIconState = open
    ? "open"
    : sending
      ? "loading"
      : items.some((i) => i.type === "exchange" && i.exchange.status === "error")
        ? "error"
        : "resting";

  // Offline: the icon dims to 60% and sending maps to the offline screen.
  useEffect(() => {
    const on = (): void => setOffline(false);
    const off = (): void => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Visual-viewport fallback for the keyboard: when the viewport
  // grows back to full height the keyboard is gone.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = (): void => {
      if (vv.height >= window.innerHeight * 0.9) setKeyboardOpen(false);
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  // Visibility rule: returning to a visible tab with a stream that
  // has had no token for >15 s treats it as timed out.
  useEffect(() => {
    const onVis = (): void => {
      if (
        document.visibilityState === "visible" &&
        sending &&
        Date.now() - lastFrameAtRef.current > VISIBILITY_STALL_MS
      ) {
        stopReasonRef.current = "watchdog";
        watchdogFiredRef.current = true;
        abortRef.current?.abort();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [sending]);

  const updateExchange = useCallback((id: string, patch: Partial<AiExchange>) => {
    setItems((prev) =>
      prev.map((it) =>
        it.type === "exchange" && it.exchange.id === id
          ? { type: "exchange", exchange: { ...it.exchange, ...patch } }
          : it,
      ),
    );
  }, []);

  const addExchange = useCallback((exchange: AiExchange) => {
    setItems((prev) => {
      const exchanges = prev.filter((i) => i.type === "exchange");
      let next = [...prev, { type: "exchange" as const, exchange }];
      if (exchanges.length + 1 > MAX_EXCHANGES) {
        // Drop the oldest pair off the top, with the quiet line.
        const firstExchangeIdx = next.findIndex((i) => i.type === "exchange");
        if (firstExchangeIdx !== -1) next = next.filter((_, i) => i !== firstExchangeIdx);
        if (!next.some((i) => i.type === "notice" && i.notice.kind === "historyLimit")) {
          next = [
            { type: "notice", notice: { id: newNoticeId(), kind: "historyLimit" } },
            ...next,
          ];
        }
      }
      return next;
    });
  }, []);

  const addNotice = useCallback((notice: AiListNotice) => {
    setItems((prev) => [...prev, { type: "notice", notice }]);
  }, []);

  const abortStream = useCallback((reason: "stop" | "close" | "scope" | "watchdog") => {
    stopReasonRef.current = reason;
    if (reason === "watchdog") watchdogFiredRef.current = true;
    abortRef.current?.abort();
  }, []);

  // --- registration / scope -------------------------------------------
  const setRegistration = useCallback(
    (r: AiPanelRegistration | null) => {
      setRegistrationState(r);
      if (!r) {
        // The registration unmounts on pages without the assistant
        // (door / check-in / guest pages): the icon hides via the
        // cleared panel context, but the scope key SURVIVES — the
        // list keeps across same-event navigation, and a later
        // different-event registration still clears it.
        return;
      }
      const key = r.eventId ?? r.pageKind;
      if (scopeKeyRef.current === null) {
        scopeKeyRef.current = key;
        return;
      }
      if (scopeKeyRef.current === key) return;
      // Scope changed: abort the in-flight stream, discard its
      // partial (it belongs to the old event), clear the list.
      abortStream("scope");
      scopeKeyRef.current = key;
      setSelectedEventId(null);
      setPickEvent(null);
      setComposerExchangeId(null);
      setSuggestionDismissed(false);
      setHasOpenedWithSuggestion(false);
      setDotExpired(false);
      setItems([{ type: "notice", notice: { id: newNoticeId(), kind: "scopeChanged" } }]);
    },
    [abortStream],
  );

  const setPanelContext = useCallback((c: AiPanelContext | null) => {
    setPanelContextState(c);
  }, []);

  /** Same event, different page: the list keeps, with a divider.
   * Called by the registration component, which knows the previous
   * page — the provider only knows the scope key. */
  const noteMovedTo = useCallback((page: string, event: string) => {
    addNotice({ id: newNoticeId(), kind: "movedTo", page, event });
  }, [addNotice]);

  const goSignIn = useCallback(() => {
    // The session expired mid-visit (5.7.7): the panel closes and
    // the host signs in again from /home. Approved text already
    // landed stays landed; the in-session history survives the
    // navigation (the provider lives in the root layout).
    setOpen(false);
    router.push("/home");
  }, [router]);

  // --- open / close -----------------------------------------------------
  const openPanel = useCallback(() => {
    if (suggestion) setHasOpenedWithSuggestion(true);
    setOpen(true);
  }, [suggestion]);

  const closePanel = useCallback(() => {
    if (sending) {
      // Closing mid-generation cancels it — and leaves no partial
      // behind (UX-NOTES §2).
      abortStream("close");
      setItems((prev) =>
        prev.filter((i) => !(i.type === "exchange" && i.exchange.id === streamingExchangeId)),
      );
      setSending(false);
      setStreamingExchangeId(null);
    }
    setOpen(false);
    setComposerExchangeId(null);
    iconRef.current?.focus();
  }, [sending, streamingExchangeId, abortStream]);

  const togglePanel = useCallback(() => {
    if (open) closePanel();
    else openPanel();
  }, [open, openPanel, closePanel]);

  // --- send ---------------------------------------------------------------
  /** The kind a question is most likely drafting, for the partial
   * card fallback only (the done frame's kind is authoritative).
   * Chip taps carry their kind; free text falls back to the page's
   * default (reminder on dashboard/guests, invitation elsewhere) —
   * the same rule as the server's generic-verb fallback. */
  const kindForMessage = useCallback(
    (message: string, pageKind: AiPageKind): AiPanelKind => {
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
      ];
      for (const [chip, kind] of chipKinds) {
        if (message.trim() === chip.trim()) return kind;
      }
      return pageKind === "dashboard" || pageKind === "guests" ? "reminder" : "invitation";
    },
    [dict],
  );

  const send = useCallback(
    (message: string, variation?: AiPanelVariation, opts?: { exchangeId?: string; append?: boolean; eventIdOverride?: string }) => {
      const trimmed = message.trim();
      if (!trimmed || !registration) return;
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

      const isVariation = Boolean(opts?.exchangeId);
      let exchangeId = opts?.exchangeId;
      if (!exchangeId) {
        const exchange: AiExchange = {
          id: newExchangeId(),
          question: trimmed,
          kind: variation?.kind ?? kindForMessage(trimmed, pageKind),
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
          });
        }
      }

      const targetId = exchangeId;
      const facts = pageKind === "new" ? getAiPanelPreviewFacts() : null;
      const body: Record<string, unknown> = {
        capability: "writing",
        message: trimmed,
        pageKind,
        language: lang,
        ...(eventId ? { eventId } : {}),
        ...(facts ? { facts: { name: facts.name, date: facts.date, venueName: facts.venueName ?? undefined, mealOptions: facts.mealOptions } } : {}),
        ...(variation ? { variation } : {}),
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
              if (frame.answerKind === "notYet") {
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
    [registration, selectedEventId, lang, dict, addExchange, updateExchange, kindForMessage],
  );

  const sendChip = useCallback(
    (chipText: string) => {
      send(chipText);
    },
    [send],
  );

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

  const continueExchange = useCallback(
    (id: string) => {
      const current = itemsRef.current.find(
        (i) => i.type === "exchange" && i.exchange.id === id,
      ) as { type: "exchange"; exchange: AiExchange } | undefined;
      if (!current) return;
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
      const landed = kind === "invitation" ? "invite" : "thankYou";
      if (dispatchAiPanelApprove(kind, text)) {
        updateExchange(id, { draft: { ...draft, landed } });
        return;
      }
      if (eventId) {
        void hostFetch(`/api/events/${eventId}`, eventId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...csrfHeaders() },
          body: JSON.stringify({ inviteText: text, aiApproved: true }),
        }).then((res) => {
          if (res.ok) updateExchange(id, { draft: { ...draft, landed } });
        });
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

  const value: AiAssistantContextValue = {
    open,
    items,
    registration,
    panelContext,
    sending,
    streamingExchangeId,
    suggestion,
    suggestionDismissed,
    dotVisible,
    iconState,
    keyboardOpen,
    offline,
    composerExchangeId,
    pickEvent,
    inputValue,
    iconRef,
    setInputValue,
    setKeyboardOpen,
    openPanel,
    closePanel,
    togglePanel,
    send,
    sendChip,
    stop,
    continueExchange,
    discardPartial,
    retryExchange,
    editDraft,
    toneDraft,
    shorterLonger,
    tryAnother,
    approveDraft,
    dismissDraft,
    startOver,
    restoreVariant,
    copyNote,
    viewDraft,
    pickEventCard,
    dismissSuggestion,
    openComposer,
    closeComposer,
    setRegistration,
    setPanelContext,
    noteMovedTo,
    goSignIn,
  };

  // The provider renders NO chrome: the icon + panel are rendered
  // by the shell in the feature's `index.tsx` (D-B7) — this leaf
  // cannot import the icon/panel leaves (R2/R6).
  return (
    <AiAssistantContext.Provider value={value}>
      {children}
    </AiAssistantContext.Provider>
  );
}
