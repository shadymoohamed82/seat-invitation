"use client";

/**
 * Webhook section of Settings -> Integrations (S5b, moved S6) — plain words, promise
 * first: nothing leaves without your approval. One distinct
 * card, one next step at a time (add an address, copy the secret
 * shown once, choose a moment), choice diet throughout: one
 * preset, approved notes to your own program, ids/counts only.
 * All authority is server-side; this renders the owner-scoped
 * overview and posts actions back. The signing secret exists in
 * this component only between the create/rotate response and
 * the organizer copying it — it is never re-fetched. Because it
 * is shown once, every failure around it says so in place: a
 * copy that did not happen never reads as "Copied", a create/
 * rotate whose response carries no secret is an alert (never
 * silent done, and any older secret on screen is dropped — a
 * rotate may have just invalidated it), and the error copy is
 * the what/why/next error triple, never automationError: its "reload"
 * advice would lose the secret for good. Load/empty/busy
 * honesty is the parent's (IntegrationsClient gates on data/
 * error; the overview hook alerts and finally-clears busy, and
 * act returning null means it already alerted — no second one).
 */
import { useState } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";

export interface WebhookOverviewData {
  configured: boolean;
  endpoints: {
    id: string; url: string; enabled: boolean;
    secretVersion: number; createdAt: string;
  }[];
  deliveries: {
    id: string; endpointId: string; eventType: string;
    status: string; attempts: number; lastStatus: number | null;
    createdAt: string;
  }[];
  deadLetters: number;
}

interface Props {
  dict: Dict;
  lang: Lang;
  webhooks: WebhookOverviewData;
  triggers: readonly string[];
  triggerLabel: (t: string) => string;
  busy: string | null;
  act: (key: string, body: unknown, done?: string) => Promise<unknown>;
}

export default function WebhookSection(
  { dict, lang, webhooks, triggers, triggerLabel, busy, act }: Props,
) {
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [secretMissing, setSecretMissing] = useState(false);
  const [trigger, setTrigger] = useState<string>(triggers[0]);
  const [endpointId, setEndpointId] = useState("");
  const enabledEndpoints = webhooks.endpoints.filter((e) => e.enabled);
  // A chosen endpoint switched off since (server truth via props)
  // is no longer chosen — never submit a dead endpoint.
  const chosenEndpoint =
    enabledEndpoints.some((e) => e.id === endpointId)
      ? endpointId : enabledEndpoints[0]?.id || "";

  const statusLabel = (s: string): string => ({
    succeeded: dict.automationWebhookStatusDelivered,
    failed_retry: dict.automationWebhookStatusWillRetry,
    dead_letter: dict.automationWebhookStatusCouldNot,
    pending: dict.automationWebhookStatusWaiting,
    sending: dict.automationWebhookStatusSending,
  }[s] ?? s);
  const when = (iso: string): string => new Intl.DateTimeFormat(
    lang === "ar" ? "ar-EG" : "en-GB",
    { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
  ).format(new Date(iso));

  async function withSecret(key: string, body: unknown) {
    setSecretMissing(false);
    let result: { secret?: string } | null;
    try {
      result = await act(key, body) as { secret?: string } | null;
    } catch {
      // The parent hook alerts and returns null itself; this only
      // guards a rejecting act so it never dies unhandled/silent.
      setSecretMissing(true);
      return null;
    }
    if (result === null) return null; // parent already alerted
    if (result.secret) {
      setSecret(result.secret); setCopied(false); setCopyFailed(false);
    } else {
      // Succeeded server-side but no shown-once secret arrived:
      // say so, and drop any older secret still on screen — a
      // rotate may have just invalidated it.
      setSecret(null); setCopied(false); setCopyFailed(false);
      setSecretMissing(true);
    }
    return result;
  }

  async function copySecret() {
    if (!secret) return;
    try {
      // No optional chain: a missing clipboard API must fail
      // honestly here, not throw past a silent catch.
      await navigator.clipboard.writeText(secret);
      setCopied(true); setCopyFailed(false);
    } catch {
      // Never claim "Copied"; the secret stays on screen,
      // selectable, to copy by hand before leaving.
      setCopied(false); setCopyFailed(true);
    }
  }

  return (
    <section className="chrome-card p-5" aria-labelledby="automation-webhook-title">
      <h2 id="automation-webhook-title" className="text-lg font-bold">
        {dict.automationWebhookTitle}
      </h2>
      <p className="mt-2 text-sm leading-relaxed chrome-ink-2">
        {dict.automationWebhookWhat}
      </p>
      <p className="mt-2 text-base font-semibold leading-relaxed">
        {dict.automationWebhookPromise}
      </p>

      {!webhooks.configured ? (
        <p className="mt-4 text-sm leading-relaxed" role="status">
          {dict.automationWebhookNotConfigured}
        </p>
      ) : (
        <>
          <form
            className="mt-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void withSecret("webhook-add", {
                action: "create_webhook_endpoint", url,
              }).then((ok) => { if (ok) setUrl(""); });
            }}
          >
            <div>
              <label htmlFor="webhook-url" className="text-sm font-bold">
                {dict.automationWebhookUrl}
              </label>
              <input
                id="webhook-url" required type="url" dir="ltr"
                value={url} placeholder="https://example.com/notes"
                onChange={(e) => setUrl(e.target.value)}
                className="chrome-input mt-2 w-full px-4 py-3 text-base"
              />
            </div>
            <button
              type="submit" disabled={busy !== null || !url.trim()}
              className="btn-gold min-h-11 rounded-full px-5 py-3 text-sm font-bold"
            >
              {busy === "webhook-add"
                ? dict.automationWebhookAdding : dict.automationWebhookAdd}
            </button>
          </form>

          {secretMissing && (
            <p className="mt-5 text-sm font-semibold" role="alert">
              {`${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`}
            </p>
          )}

          {secret && (
            <div className="mt-5 space-y-2" role="status">
              <p className="text-sm font-bold">
                {dict.automationWebhookSecretTitle}
              </p>
              <p className="text-sm leading-relaxed chrome-ink-2">
                {dict.automationWebhookSecretWhat}
              </p>
              <p dir="ltr" className="break-all text-sm font-semibold">
                <code className="select-all">{secret}</code>
              </p>
              <button
                type="button"
                className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                onClick={() => void copySecret()}
              >
                {copied ? dict.automationWebhookCopied : dict.automationWebhookCopy}
              </button>
              {copyFailed && (
                <p className="text-sm font-semibold" role="alert">
                  {`${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`}
                </p>
              )}
            </div>
          )}

          {webhooks.endpoints.length === 0 ? (
            <p className="mt-5 text-sm leading-relaxed chrome-ink-2">
              {dict.automationWebhookEndpointsEmpty}
            </p>
          ) : (
            <div className="mt-5 space-y-3">
              {webhooks.endpoints.map((endpoint) => (
                <div key={endpoint.id} className="space-y-2">
                  <p dir="ltr" className="break-all text-sm font-semibold text-start">
                    {endpoint.url}
                  </p>
                  <p className="text-sm chrome-ink-2">
                    {endpoint.enabled
                      ? dict.automationWebhookOn : dict.automationWebhookOff}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button" disabled={busy !== null}
                      className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                      onClick={() => void act(endpoint.id, {
                        action: "set_webhook_endpoint_enabled",
                        endpointId: endpoint.id, enabled: !endpoint.enabled,
                      })}
                    >
                      {endpoint.enabled
                        ? dict.automationWebhookTurnOff
                        : dict.automationWebhookTurnOn}
                    </button>
                    <button
                      type="button" disabled={busy !== null}
                      className="chrome-btn-secondary min-h-11 rounded-full px-5 py-3 text-sm font-bold"
                      onClick={() => void withSecret(`rotate-${endpoint.id}`, {
                        action: "rotate_webhook_endpoint",
                        endpointId: endpoint.id,
                      })}
                    >
                      {dict.automationWebhookRotate}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {enabledEndpoints.length > 0 && (
            <form
              className="mt-6 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void act("webhook-rule", {
                  action: "create_rule",
                  name: dict.automationWebhookRuleKind,
                  trigger, actionKind: "webhook_delivery",
                  askFirst: true, endpointId: chosenEndpoint,
                }, dict.automationWebhookRuleCreated);
              }}
            >
              <div>
                <label htmlFor="webhook-trigger" className="text-sm font-bold">
                  {dict.automationWhen}
                </label>
                <select
                  id="webhook-trigger" value={trigger}
                  onChange={(e) => setTrigger(e.target.value)}
                  className="chrome-input mt-2 w-full px-4 py-3 text-base"
                >
                  {triggers.map((t) => (
                    <option key={t} value={t}>{triggerLabel(t)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="webhook-endpoint" className="text-sm font-bold">
                  {dict.automationWebhookEndpointLabel}
                </label>
                <select
                  id="webhook-endpoint" value={chosenEndpoint}
                  onChange={(e) => setEndpointId(e.target.value)}
                  className="chrome-input mt-2 w-full px-4 py-3 text-base"
                >
                  {enabledEndpoints.map((endpoint) => (
                    <option key={endpoint.id} value={endpoint.id}>
                      {endpoint.url}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit" disabled={busy !== null || !chosenEndpoint}
                className="btn-gold min-h-11 rounded-full px-5 py-3 text-sm font-bold"
              >
                {dict.automationWebhookCreate}
              </button>
            </form>
          )}
        </>
      )}

      <h3 className="mt-7 text-base font-bold">
        {dict.automationWebhookDeliveriesTitle}
      </h3>
      {webhooks.deadLetters > 0 && (
        <p className="mt-2 text-sm leading-relaxed" role="status">
          {dict.automationWebhookDeadLetters.replace(
            "{count}", String(webhooks.deadLetters))}
        </p>
      )}
      {webhooks.deliveries.length === 0 ? (
        <p className="mt-2 text-sm leading-relaxed chrome-ink-2">
          {dict.automationWebhookDeliveriesEmpty}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {webhooks.deliveries.map((delivery) => (
            <li key={delivery.id} className="text-sm leading-relaxed">
              {triggerLabel(delivery.eventType)} — {statusLabel(delivery.status)}
              <span className="chrome-ink-2"> · {when(delivery.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
