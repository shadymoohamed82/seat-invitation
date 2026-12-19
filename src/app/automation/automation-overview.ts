"use client";

/**
 * Shared owner-scoped automation overview state (shape S6).
 * One fetch + one action channel for the Prepared-for-you room
 * zones and the Settings -> Integrations developer corner, so a
 * decision in Waiting is never stale in Done. All authority is
 * server-side; tenant is the session, no account id is sent.
 */
import { useCallback, useEffect, useState } from "react";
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
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await api();
    if (!res.ok) { setError(true); return; }
    setData((await res.json()) as AutomationOverview);
  }, []);
  useEffect(() => { if (enabled) void load(); }, [load, enabled]);

  const act: AutomationAct = useCallback(async (key, body, done) => {
    setBusy(key); setError(false); setNotice(null);
    try {
      const res = await api({ method: "POST", body: JSON.stringify(body) });
      if (!res.ok) { setError(true); return null; }
      const result: unknown = await res.json().catch(() => ({}));
      if (done) setNotice(done);
      await load();
      return result;
    } catch {
      setError(true);
      return null;
    } finally {
      setBusy(null);
    }
  }, [load]);

  return { data, error, notice, busy, act };
}
