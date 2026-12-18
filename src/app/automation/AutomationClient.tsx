"use client";

/**
 * Automation surface (S5) — plain words only: reminders that
 * prepare themselves, drafts that wait for the organizer to send
 * personally, decisions that wait for exact approval. One
 * distinct element (the no-send promise) and one next step
 * (create the first reminder, or act on what is waiting).
 * All authority is server-side; this renders the owner-scoped
 * /api/automation overview and posts actions back.
 */
import { useCallback, useEffect, useState } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import WebhookSection, { type WebhookOverviewData } from "./WebhookSection";

interface Rule {
  id: string; name: string; enabled: boolean; trigger: string;
  action: { kind: string; channel?: string };
  capabilities: string[];
}
interface Run {
  id: string; ruleId: string; eventType: string; status: string;
  bindingHash: string; createdAt: string;
  action: { kind: string };
}
interface InboxItem {
  id: string; kind: string; eventType: string;
  channel: string | null; status: string; createdAt: string;
}
interface Overview {
  enabled: boolean; rules: Rule[]; runs: Run[]; inbox: InboxItem[];
  webhooks: WebhookOverviewData;
  counts: { enabledRules: number; waitingApproval: number;
    openInbox: number; deadLetters: number };
}

const TRIGGERS = [
  "guest.rsvp_confirmed", "guest.rsvp_declined", "guest.checked_in",
  "seating.capacity_reached", "event.created", "event.published",
] as const;

async function api(init?: RequestInit): Promise<Response> {
  return fetch("/api/automation", {
    ...init,
    headers: {
      "content-type": "application/json", ...csrfHeaders(),
      ...(init?.headers ?? {}),
    },
  });
}

export default function AutomationClient(
  { dict, lang }: { dict: Dict; lang: Lang },
) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<string>(TRIGGERS[0]);
  const [actionKind, setActionKind] = useState("organizer_task");
  const [channel, setChannel] = useState("whatsapp");
  const [askFirst, setAskFirst] = useState(false);

  const load = useCallback(async () => {
    const res = await api();
    if (!res.ok) { setError(true); return; }
    setData((await res.json()) as Overview);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(
    key: string, body: unknown, done?: string,
  ): Promise<unknown> {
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
  }

  const triggerLabel = (t: string): string => ({
    "guest.rsvp_confirmed": dict.automationTriggerConfirmed,
    "guest.rsvp_declined": dict.automationTriggerDeclined,
    "guest.checked_in": dict.automationTriggerCheckedIn,
    "seating.capacity_reached": dict.automationTriggerCapacity,
    "event.created": dict.automationTriggerCreated,
    "event.published": dict.automationTriggerPublished,
    "reminder.awaiting_reply": dict.automationTriggerAwaiting,
    "reminder.approvals_waiting": dict.automationTriggerApprovals,
    "reminder.unseated_confirmed": dict.automationTriggerUnseated,
    "reminder.door_not_ready": dict.automationTriggerDoor,
  }[t] ?? t);
  // Default rules render their localized label, never the stored
  // name (EN/AR purity); authored rules keep the organizer's name.
  const ruleLabel = (rule: Rule): string => ({
    "default-awaiting-reply": dict.automationTriggerAwaiting,
    "default-approvals-waiting": dict.automationTriggerApprovals,
    "default-unseated-confirmed": dict.automationTriggerUnseated,
    "default-door-not-ready": dict.automationTriggerDoor,
    "default-capacity-reached": dict.automationTriggerCapacity,
  }[rule.id] ?? rule.name);
  const statusLabel = (s: string): string => ({
    queued: dict.automationStatusQueued,
    pending_approval: dict.automationStatusPendingApproval,
    running: dict.automationStatusRunning,
    succeeded: dict.automationStatusSucceeded,
    failed_retry: dict.automationStatusFailedRetry,
    dead_letter: dict.automationStatusDeadLetter,
    rejected: dict.automationStatusRejected,
    expired: dict.automationStatusExpired,
    cancelled: dict.automationStatusCancelled,
  }[s] ?? s);
  const channelLabel = (c: string | null): string => ({
    whatsapp: dict.automationChannelWhatsapp,
    email: dict.automationChannelEmail,
    sms: dict.automationChannelSms,
  }[c ?? ""] ?? "");
  const when = (iso: string): string => new Intl.DateTimeFormat(
    lang === "ar" ? "ar-EG" : "en-GB",
    { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
  ).format(new Date(iso));

  if (data === null && !error) {
    return <p className="mt-8 text-sm chrome-ink-2" role="status">{dict.loading}</p>;
  }
  const waiting = (data?.runs ?? []).filter((r) => r.status === "pending_approval");
  const openInbox = (data?.inbox ?? []).filter((i) => i.status === "open");
  const closedInbox = (data?.inbox ?? []).filter((i) => i.status !== "open");

  return (
    <div className="mt-6 space-y-8">
      <section className="chrome-card p-5" aria-label={dict.automationPromise}>
        <p className="text-base font-semibold leading-relaxed">
          {dict.automationPromise}
        </p>
        {data && (
          <p className="mt-2 text-sm chrome-ink-2">
            {dict.automationCounts
              .replace("{rules}", String(data.counts.enabledRules))
              .replace("{waiting}", String(data.counts.waitingApproval))
              .replace("{open}", String(data.counts.openInbox))}
          </p>
        )}
        {data && waiting.length === 0 && openInbox.length === 0 && (
          <p className="mt-2 text-sm leading-relaxed">{dict.automationNextStep}</p>
        )}
        <button
          type="button" disabled={busy !== null}
          className="chrome-btn-secondary mt-4 min-h-11 rounded-full px-5 py-3 text-sm font-bold"
          onClick={() => void act("run-now", { action: "run_now" })}
        >
          {busy === "run-now" ? dict.automationRunning : dict.automationRunNow}
        </button>
      </section>

      {error && (
        <p className="text-sm font-semibold" role="alert">{dict.automationError}</p>
      )}
      {notice && <p className="text-sm font-semibold" role="status">{notice}</p>}
      {data && data.counts.deadLetters > 0 && (
        <p className="text-sm leading-relaxed" role="status">
          {dict.automationDeadLetters.replace(
            "{count}", String(data.counts.deadLetters))}
        </p>
      )}

      {waiting.length > 0 && (
        <section aria-labelledby="automation-waiting-title">
          <h2 id="automation-waiting-title" className="text-lg font-bold">
            {dict.automationWaitingTitle}
          </h2>
          <div className="mt-4 space-y-4">
            {waiting.map((run) => (
              <section key={run.id} className="chrome-card p-5">
                <p className="text-base font-semibold leading-relaxed">
                  {triggerLabel(run.eventType)}
                </p>
                <p className="mt-1 text-sm chrome-ink-2">{when(run.createdAt)}</p>
                {run.action.kind === "webhook_delivery" && (
                  <p className="mt-2 text-sm leading-relaxed">
                    {dict.automationWebhookWaitingNote}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button" disabled={busy !== null}
                    className="btn-gold min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                    onClick={() => void act(run.id, {
                      action: "decide_run", runId: run.id,
                      decision: "approve", bindingHash: run.bindingHash,
                    })}
                  >
                    {dict.automationApprove}
                  </button>
                  <button
                    type="button" disabled={busy !== null}
                    className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                    onClick={() => void act(run.id, {
                      action: "decide_run", runId: run.id,
                      decision: "reject", bindingHash: run.bindingHash,
                    })}
                  >
                    {dict.automationReject}
                  </button>
                </div>
              </section>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="automation-inbox-title">
        <h2 id="automation-inbox-title" className="text-lg font-bold">
          {dict.automationInboxTitle}
        </h2>
        {openInbox.length === 0 && closedInbox.length === 0 ? (
          <p className="mt-3 text-sm leading-relaxed chrome-ink-2">
            {dict.automationInboxEmpty}
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {[...openInbox, ...closedInbox].map((item) => (
              <section key={item.id} className="chrome-card p-5">
                <p className="text-base font-semibold leading-relaxed">
                  {item.kind === "draft_message"
                    ? dict.automationInboxDraft
                    : dict.automationInboxTask}
                  {" — "}{triggerLabel(item.eventType)}
                  {item.channel ? ` · ${channelLabel(item.channel)}` : ""}
                </p>
                <p className="mt-1 text-sm chrome-ink-2">{when(item.createdAt)}</p>
                {item.kind === "draft_message" && item.status === "open" && (
                  <p className="mt-2 text-sm leading-relaxed">
                    {dict.automationDraftYouSend}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  {item.status === "open" ? (
                    <>
                      <button
                        type="button" disabled={busy !== null}
                        className="btn-gold min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                        onClick={() => void act(item.id, {
                          action: "triage_inbox", itemId: item.id, status: "done",
                        })}
                      >
                        {dict.automationDone}
                      </button>
                      <button
                        type="button" disabled={busy !== null}
                        className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                        onClick={() => void act(item.id, {
                          action: "triage_inbox", itemId: item.id, status: "dismissed",
                        })}
                      >
                        {dict.automationDismiss}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button" disabled={busy !== null}
                      className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                      onClick={() => void act(item.id, {
                        action: "triage_inbox", itemId: item.id, status: "open",
                      })}
                    >
                      {dict.automationReopen}
                    </button>
                  )}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="automation-rules-title">
        <h2 id="automation-rules-title" className="text-lg font-bold">
          {dict.automationRulesTitle}
        </h2>
        {(data?.rules ?? []).some((r) => r.id.startsWith("default-")) && (
          <p className="mt-2 text-sm leading-relaxed chrome-ink-2">
            {dict.automationDefaultsNote}
          </p>
        )}
        {(data?.rules.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm leading-relaxed chrome-ink-2">
            {dict.automationRulesEmpty}
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {(data?.rules ?? []).map((rule) => (
              <section key={rule.id} className="chrome-card p-5">
                <p className="text-base font-semibold leading-relaxed">
                  <bdi>{ruleLabel(rule)}</bdi>
                </p>
                <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
                  {rule.id.startsWith("default-")
                    ? "" : `${triggerLabel(rule.trigger)} — `}
                  {rule.action.kind === "draft_message"
                    ? dict.automationDraft
                    : rule.action.kind === "webhook_delivery"
                      ? dict.automationWebhookRuleKind
                      : dict.automationTask}
                  {rule.capabilities.includes("approval")
                    ? ` · ${dict.automationAskFirstBadge}` : ""}
                  {" · "}{rule.enabled ? dict.automationOn : dict.automationOff}
                </p>
                <button
                  type="button" disabled={busy !== null}
                  className="chrome-btn-secondary mt-4 min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                  onClick={() => void act(rule.id, {
                    action: "set_rule_enabled",
                    ruleId: rule.id, enabled: !rule.enabled,
                  })}
                >
                  {rule.enabled ? dict.automationTurnOff : dict.automationTurnOn}
                </button>
              </section>
            ))}
          </div>
        )}
      </section>

      <section className="chrome-card p-5" aria-labelledby="automation-create-title">
        <h2 id="automation-create-title" className="text-lg font-bold">
          {dict.automationCreateTitle}
        </h2>
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act("create", {
              action: "create_rule", name, trigger, actionKind, askFirst,
              ...(actionKind === "draft_message" ? { channel } : {}),
            }, dict.automationCreated).then((ok) => { if (ok) setName(""); });
          }}
        >
          <div>
            <label htmlFor="automation-name" className="text-sm font-bold">
              {dict.automationName}
            </label>
            <input
              id="automation-name" required maxLength={80} value={name}
              placeholder={dict.automationNameHint}
              onChange={(e) => setName(e.target.value)}
              className="chrome-input mt-2 w-full px-4 py-3 text-base"
            />
          </div>
          <div>
            <label htmlFor="automation-trigger" className="text-sm font-bold">
              {dict.automationWhen}
            </label>
            <select
              id="automation-trigger" value={trigger}
              onChange={(e) => setTrigger(e.target.value)}
              className="chrome-input mt-2 w-full px-4 py-3 text-base"
            >
              {TRIGGERS.map((t) => (
                <option key={t} value={t}>{triggerLabel(t)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="automation-kind" className="text-sm font-bold">
              {dict.automationThen}
            </label>
            <select
              id="automation-kind" value={actionKind}
              onChange={(e) => setActionKind(e.target.value)}
              className="chrome-input mt-2 w-full px-4 py-3 text-base"
            >
              <option value="organizer_task">{dict.automationTask}</option>
              <option value="draft_message">{dict.automationDraft}</option>
            </select>
          </div>
          {actionKind === "draft_message" && (
            <div>
              <label htmlFor="automation-channel" className="text-sm font-bold">
                {dict.automationChannel}
              </label>
              <select
                id="automation-channel" value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="chrome-input mt-2 w-full px-4 py-3 text-base"
              >
                <option value="whatsapp">{dict.automationChannelWhatsapp}</option>
                <option value="email">{dict.automationChannelEmail}</option>
                <option value="sms">{dict.automationChannelSms}</option>
              </select>
            </div>
          )}
          <label className="flex min-h-11 items-start gap-3 text-sm leading-relaxed">
            <input
              type="checkbox" checked={askFirst}
              onChange={(e) => setAskFirst(e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0"
            />
            <span>
              <span className="font-bold">{dict.automationAskFirst}</span>
              <span className="block chrome-ink-2">{dict.automationAskFirstWhat}</span>
            </span>
          </label>
          <button
            type="submit" disabled={busy !== null || !name.trim()}
            className="btn-gold min-h-11 rounded-full px-5 py-3 text-sm font-bold"
          >
            {busy === "create" ? dict.automationCreating : dict.automationCreate}
          </button>
        </form>
      </section>

      {data && (
        <WebhookSection
          dict={dict} lang={lang} webhooks={data.webhooks}
          triggers={TRIGGERS} triggerLabel={triggerLabel}
          busy={busy} act={act}
        />
      )}

      <section aria-labelledby="automation-runs-title">
        <h2 id="automation-runs-title" className="text-lg font-bold">
          {dict.automationRunsTitle}
        </h2>
        {(data?.runs.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm leading-relaxed chrome-ink-2">
            {dict.automationRunsEmpty}
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {(data?.runs ?? []).map((run) => (
              <li key={run.id} className="chrome-card px-5 py-4 text-sm leading-relaxed">
                {triggerLabel(run.eventType)} — {statusLabel(run.status)}
                <span className="chrome-ink-2"> · {when(run.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
