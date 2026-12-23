"use client";
/** Host-calm state (Wave 4 Slice 3): freeze + last print run,
 * fetched once by the dashboard composer and shared by the
 * catering freeze card and the print pack, so both read the same
 * numbers. Actions are host taps only — nothing auto-sends.
 *
 * Save honesty: a failed load is `error: "load"`, never the
 * never-frozen / never-printed empty state (the freeze and the
 * pack version may exist server-side; acting on the lie could
 * overwrite the kitchen numbers or re-claim a print version).
 * A failed tap is `error: "act"` and `act` resolves false, so
 * the print pack does not print a version nobody recorded.
 * `retry` re-runs the load in place. */
import { useCallback, useEffect, useRef, useState } from "react";
import { hostFetch } from "@/lib/host-client";
import type { CateringSnapshot, PrintPackSnapshot } from "@/lib/shared/host-calm";

export interface HostCalmClientState {
  freeze: { frozenAt: string; snapshot: CateringSnapshot } | null;
  lastPrint: { version: number; createdAt: string; snapshot: PrintPackSnapshot } | null;
}

export type HostCalmError = "load" | "act" | null;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function freezeOk(v: unknown): v is HostCalmClientState["freeze"] {
  if (v === null) return true;
  if (!isRecord(v) || typeof v.frozenAt !== "string" || !isRecord(v.snapshot)) return false;
  return typeof v.snapshot.covers === "number" && isRecord(v.snapshot.meals);
}

function lastPrintOk(v: unknown): v is HostCalmClientState["lastPrint"] {
  if (v === null) return true;
  if (!isRecord(v) || typeof v.version !== "number" || !isRecord(v.snapshot)) return false;
  return typeof v.snapshot.hash === "string" && Array.isArray(v.snapshot.cards);
}

/** A 200 with the wrong shape is a failed load, not an empty state. */
function loadOk(data: unknown): data is HostCalmClientState {
  return isRecord(data) && freezeOk(data.freeze) && lastPrintOk(data.lastPrint);
}

export function useHostCalm(eventId: string) {
  const [state, setState] = useState<HostCalmClientState>({ freeze: null, lastPrint: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<HostCalmError>(null);
  // Overlapping loads (mount + retry): only the latest may land.
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const r = await hostFetch(`/api/events/${eventId}/host-calm`, eventId);
      if (!r.ok) throw new Error("host-calm load failed");
      const data: unknown = await r.json();
      if (!loadOk(data)) throw new Error("host-calm load shape");
      if (loadSeq.current !== seq) return;
      setState(data);
      setError(null);
    } catch {
      if (loadSeq.current === seq) setError("load");
    }
  }, [eventId]);

  useEffect(() => {
    void load();
    return () => { loadSeq.current += 1; };
  }, [load]);

  const act = useCallback(async (
    action: "freeze" | "unfreeze" | "print",
    hasSeating?: boolean,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await hostFetch(`/api/events/${eventId}/host-calm`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, hasSeating }),
      });
      if (!r.ok) throw new Error("host-calm act failed");
      const data: unknown = await r.json();
      if (!isRecord(data)) throw new Error("host-calm act shape");
      if ("freeze" in data && !freezeOk(data.freeze)) throw new Error("host-calm act shape");
      if ("lastPrint" in data && !lastPrintOk(data.lastPrint)) throw new Error("host-calm act shape");
      if (!("freeze" in data) && !("lastPrint" in data)) throw new Error("host-calm act shape");
      setState((s) => ({
        freeze: "freeze" in data ? (data.freeze as HostCalmClientState["freeze"]) : s.freeze,
        lastPrint: "lastPrint" in data ? (data.lastPrint as HostCalmClientState["lastPrint"]) : s.lastPrint,
      }));
      setError(null);
      return true;
    } catch {
      setError("act");
      return false;
    } finally {
      setBusy(false);
    }
  }, [eventId]);

  return { ...state, busy, error, retry: load, act };
}
