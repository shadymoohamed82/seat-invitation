/**
 * Per-page registration (D-SH5): a host page mounts this component
 * and the assistant icon appears on that page — nowhere else.
 *
 * It registers the page (pageKind + eventId + the /home event list)
 * with the provider in the root layout, and fetches the panel
 * context from the server — the icon decision is server-
 * authoritative: the endpoint answers `{visible:false}` for
 * deputies, door-team PIN sessions, guest tokens and signed-out
 * visitors, so those pages never render the icon.
 *
 * Same event, different page: the provider keeps the message list
 * and adds a `movedTo` divider. Different event: the provider
 * clears the list with a `scopeChanged` notice and aborts any
 * in-flight stream, discarding its partial (UX-NOTES §8.5).
 */
"use client";

import { useEffect, useRef } from "react";
import { hostFetch } from "@/lib/host-client";
import { useAiAssistant } from "@/lib/ai-panel-context";
import type {
  AiPageKind,
  AiPanelContext,
  AiPanelEventRef,
  AiPanelRegistration,
} from "@/lib/ai-panel-types";

export function AiAssistantRegistration(props: {
  pageKind: AiPageKind;
  /** The page's own name, for the `movedTo` divider. */
  pageName: string;
  eventId?: string | null;
  /** /home only: the host's events, for the pickEvent cards. */
  events?: AiPanelEventRef[];
  /** True when the page has a fixed bottom bar (icon offset rule). */
  hasBottomBar?: boolean;
}) {
  const { pageKind, pageName, eventId, events, hasBottomBar } = props;
  const ai = useAiAssistant();
  const prevKeyRef = useRef<string | null>(null);

  // Register the page; note a same-event page move.
  useEffect(() => {
    const registration: AiPanelRegistration = {
      pageKind,
      eventId: eventId ?? null,
      events,
      hasBottomBar: hasBottomBar ?? false,
    };
    const key = `${pageKind}:${eventId ?? ""}`;
    const prevKey = prevKeyRef.current;
    prevKeyRef.current = key;
    const scopeKey = eventId ?? pageKind;
    if (prevKey !== null && prevKey !== key) {
      // Same event, different page: the list keeps, with a divider.
      // (A different event is handled by the provider's scope
      // change: the list clears with a `scopeChanged` notice.)
      const prevScope = prevKey.split(":")[1] || prevKey.split(":")[0];
      if (prevScope === scopeKey) {
        ai.noteMovedTo(pageName, ai.panelContext?.eventName ?? "");
      }
    }
    ai.setRegistration(registration);
    return () => {
      ai.setRegistration(null);
      ai.setPanelContext(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKind, pageName, eventId, events, hasBottomBar]);

  // Panel context: the server decides visibility. Always HTTP 200;
  // any failure means "not visible" (never fail open).
  //
  // Deps include pageName on purpose (V44/W2): the registration
  // effect above re-runs when pageName changes — a language switch
  // changes dict.dashboard — and its cleanup clears panelContext.
  // If this fetch did not re-run on the same trigger, panelContext
  // would stay null and the shell (icon renders only when
  // panelContext?.visible) would lose the icon until a reload or a
  // navigation remounted this component. The fetch is cheap and
  // idempotent, so re-running it here is the whole fix.
  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const url = eventId
          ? `/api/ai/panel-context?eventId=${encodeURIComponent(eventId)}`
          : "/api/ai/panel-context";
        const res = eventId
          ? await hostFetch(url, eventId)
          : await fetch(url, { credentials: "same-origin" });
        const data = (await res.json().catch(() => null)) as
          AiPanelContext | null;
        if (!data || typeof data.visible !== "boolean" ||
            (data.visible && (!data.capabilities ||
              typeof data.capabilities !== "object"))) {
          throw new Error("panel context shape");
        }
        if (!cancelled) ai.setPanelContext(data);
      } catch {
        if (!cancelled) {
          ai.setPanelContext({ visible: false, scopeKind: eventId ? "event" : "account" });
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, pageName]);

  return null;
}
