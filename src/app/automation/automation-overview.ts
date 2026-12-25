"use client";

/**
 * Shared owner-scoped automation overview state (shape S6).
 * One fetch + one action channel for the Prepared-for-you room
 * zones and the Settings -> Integrations developer corner, so a
 * decision in Waiting is never stale in Done. All authority is
 * server-side; tenant is the session, no account id is sent.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { csrfHeaders } from "@/lib/host-client";
import type { WebhookOverviewData } from
  "@/app/settings/integrations/WebhookSection";

export interface AutomationRule {
  id: string; name: string; enabled: boolean; trigger: string;
  action: { kind: string; channel?: string };
  capabilities: string[];
}
export interface AutomationRun {
  id: string; ruleId: string; eventType: string; status: string;
  bindingHash: string; createdAt: string;
  action: { kind: string };
}
export interface AutomationInboxItem {
  id: string; kind: string; eventType: string;
  channel: string | null; status: string; createdAt: string;
}
export interface AutomationOverview {
  enabled: boolean; rules: AutomationRule[]; runs: AutomationRun[];
  inbox: AutomationInboxItem[];
  webhooks: WebhookOverviewData;
  counts: { enabledRules: number; waitingApproval: number;
    openInbox: number; deadLetters: number };
}

export const AUTOMATION_TRIGGERS = [
  "guest.rsvp_confirmed", "guest.rsvp_declined", "guest.checked_in",
  "seating.capacity_reached", "event.created", "event.published",
] as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/** Real /api/automation shape: a malformed 200 is a failed load
 * (error/stale + retry), never an empty overview or a crash. */
export function isAutomationOverview(v: unknown): v is AutomationOverview {
  if (!isRecord(v) || typeof v.enabled !== "boolean") return false;
  if (!Array.isArray(v.rules) || !Array.isArray(v.runs) ||
      !Array.isArray(v.inbox) || !isRecord(v.webhooks) ||
      !isRecord(v.counts)) return false;
  return ["enabledRules", "waitingApproval", "openInbox", "deadLetters"]
    .every((k) => typeof (v.counts as Record<string, unknown>)[k] === "number");
}

export type AutomationAct = (
  key: string, body: unknown, done?: string,
) => Promise<unknown>;

async function api(init?: RequestInit): Promise<Response> {
  return fetch("/api/automation", {
    ...init,
    headers: {
      "content-type": "application/json", ...csrfHeaders(),
      ...(init?.headers ?? {}),
    },
  });
}

export function useAutomationOverview(enabled = true) {
  const [data, setData] = useState<AutomationOverview | null>(null);
  // `error`: nothing trustworthy to show for what just failed — the
  // first load never landed, or an action POST failed (act resolves
  // null; the surface alerts). `stale`: a refresh failed while known
  // data is on screen — keep showing it, say it may be behind, and
  // offer an in-place retry. The two never blur: a refresh failure
  // after a successful POST (a shown-once webhook secret may be in
  // the result) must not read as "that did not work, reload".
  const [error, setError] = useState(false);
  const [stale, setStale] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const dataRef = useRef<AutomationOverview | null>(null);
  const busyRef = useRef<string | null>(null);
  // Overlapping loads: only the latest response may write state.
  const loadSeq = useRef(0);

  // Resolves true when fresh data landed. Never rejects: a failed
  // load is state (error when nothing is known yet, stale when
  // known data stays on screen), not an unhandled rejection that
  // leaves the surface on "Loading…" forever.
  const load = useCallback(async (): Promise<boolean> => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const res = await api();
      if (!res.ok) throw new Error(`overview load ${res.status}`);
      const fresh: unknown = await res.json().catch(() => null);
      if (!isAutomationOverview(fresh)) throw new Error("overview load shape");
      if (seq !== loadSeq.current) return false;
      dataRef.current = fresh;
      setData(fresh);
      setError(false);
      setStale(false);
      return true;
    } catch {
      if (seq !== loadSeq.current) return false;
      if (dataRef.current) setStale(true);
      else setError(true);
      return false;
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);
  useEffect(() => { if (enabled) void load(); }, [load, enabled]);

  const retry = useCallback(() => { void load(); }, [load]);

  const act: AutomationAct = useCallback(async (key, body, done) => {
    // One action at a time: a double submit (or a second action
    // while one is in flight) posts nothing and resolves null —
    // the in-flight action owns the alert/result, so no second
    // secret is issued and no notice races it.
    if (busyRef.current !== null) return null;
    busyRef.current = key;
    setBusy(key); setError(false); setNotice(null);
    try {
      const res = await api({ method: "POST", body: JSON.stringify(body) });
      if (!res.ok) { setError(true); return null; }
      const result: unknown = await res.json().catch(() => null);
      if (!isRecord(result)) { setError(true); return null; }
      if (done) setNotice(done);
      // The POST succeeded — its result (possibly a shown-once
      // secret) is returned whatever the refresh does. A failed
      // refresh only marks the list stale; it never turns a done
      // action into a null the caller reads as "did not happen".
      const refreshed = await load();
      if (!refreshed) { setError(false); setStale(true); }
      return result;
    } catch {
      setError(true);
      return null;
    } finally {
      busyRef.current = null;
      setBusy(null);
    }
  }, [load]);

  return { data, error, stale, notice, busy, loading, act, retry };
}
