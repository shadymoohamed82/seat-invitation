"use client";
/** Host-calm state (Wave 4 Slice 3): freeze + last print run,
 * fetched once by the dashboard composer and shared by the
 * catering freeze card and the print pack, so both read the same
 * numbers. Actions are host taps only — nothing auto-sends. */
import { useCallback, useEffect, useState } from "react";
import { hostFetch } from "@/lib/host-client";
import type { CateringSnapshot, PrintPackSnapshot } from "@/lib/shared/host-calm";

export interface HostCalmClientState {
  freeze: { frozenAt: string; snapshot: CateringSnapshot } | null;
  lastPrint: { version: number; createdAt: string; snapshot: PrintPackSnapshot } | null;
}

export function useHostCalm(eventId: string) {
  const [state, setState] = useState<HostCalmClientState>({ freeze: null, lastPrint: null });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    hostFetch(`/api/events/${eventId}/host-calm`, eventId)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (live && data) setState(data); })
      .catch(() => { /* calm card stays in its never-frozen state */ });
    return () => { live = false; };
  }, [eventId]);

  const act = useCallback(async (action: "freeze" | "unfreeze" | "print", hasSeating?: boolean) => {
    setBusy(true);
    try {
      const r = await hostFetch(`/api/events/${eventId}/host-calm`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, hasSeating }),
      });
      if (!r.ok) return;
      const data = await r.json();
      setState((s) => ({
        freeze: "freeze" in data ? data.freeze : s.freeze,
        lastPrint: "lastPrint" in data ? data.lastPrint : s.lastPrint,
      }));
    } finally {
      setBusy(false);
    }
  }, [eventId]);

  return { ...state, busy, act };
}
