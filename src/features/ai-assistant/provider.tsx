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
 * Row 7 split: pure helpers in `@/lib/ai-panel-helpers`, sending/
 * streaming in `@/lib/ai-panel-stream`, create-flow + draft-card
 * actions in `@/lib/ai-panel-actions` — this leaf owns state,
 * registration/scope, suggestion dot, and open/close only.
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
import { AiAssistantContext, type AiAssistantContextValue } from "@/lib/ai-panel-context";
import {
  MAX_EXCHANGES,
  SUGGESTION_DOT_MS,
  VISIBILITY_STALL_MS,
  newNoticeId,
  type AiPanelDeps,
} from "@/lib/ai-panel-helpers";
import { useAiPanelStream } from "@/lib/ai-panel-stream";
import { useAiPanelActions } from "@/lib/ai-panel-actions";
import type {
  AiExchange,
  AiIconState,
  AiListItem,
  AiListNotice,
  AiPanelContext,
  AiPanelRegistration,
  AiPanelVariation,
} from "@/lib/ai-panel-types";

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
    // Slice 5: the dot is the producer's — only while a real verb
    // exists (producerNeeds), never a generic counts nag.
    if (!panelContext?.visible || !panelContext.capabilities?.producer || (panelContext.producerNeeds ?? 0) <= 0 || awaiting <= 0 || daysToGo == null) return null;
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

  // --- stream + actions (shared hooks, row 7) ---------------------------
  const deps: AiPanelDeps = {
    dict, lang, router, registration, panelContext, selectedEventId,
    streamingExchangeId, pickEvent, itemsRef, abortRef, stopReasonRef,
    watchdogFiredRef, lastFrameAtRef, setItems, setSending,
    setStreamingExchangeId, setPickEvent, setSelectedEventId,
    setInputValue, setComposerExchangeId, setSuggestionDismissed,
    updateExchange, addExchange, addNotice, abortStream, closePanel,
  };
  const { send, sendChip, sendCreateChip, stop } = useAiPanelStream(deps);
  const actions = useAiPanelActions({ ...deps, send });
  const {
    confirmCreate, retryCreate, notYetCreate, startOverCreate,
    createManually, dismissCreated, draftInviteForCreated,
    continueExchange, discardPartial, retryExchange, editDraft,
    toneDraft, shorterLonger, tryAnother, approveDraft, dismissDraft,
    startOver, restoreVariant, copyNote, viewDraft, pickEventCard,
    dismissSuggestion, openComposer, closeComposer,
  } = actions;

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
    sendCreateChip,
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
    confirmCreate,
    retryCreate,
    notYetCreate,
    startOverCreate,
    createManually,
    dismissCreated,
    draftInviteForCreated,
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
