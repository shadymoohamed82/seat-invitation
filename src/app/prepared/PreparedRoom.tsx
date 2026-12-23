"use client";

/**
 * The Prepared-for-you room (shape S6): agent proposals and
 * automation reminders are one story in three calm zones —
 * Waiting for you / Watching / Done. Webhooks are not here;
 * they live in Settings -> Integrations. Nothing in this room
 * sends, publishes or deletes: decisions are the organizer's
 * tap on an exact change, drafts wait to be sent personally.
 *
 * Failure honesty (same contract as Settings -> Integrations):
 * a first automation load that fails is the load-failed notice
 * with an in-place Try again, never empty zones reading as
 * "nothing waiting"; a refresh that fails after data is on
 * screen keeps it visible, names it as possibly behind, and
 * offers the same in-place retry — stale is never shown as
 * fresh. dict.automationError ("Reload and try again") never
 * renders here; action failures use the generic dict.error.
 */
import { useState } from "react";
import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { agentCopy } from "@/app/agent/agent-copy";
import AgentSurface from "@/app/agent/AgentSurface";
import ApprovalsPanel from "@/app/agent/approvals/ApprovalsPanel";
import { useAutomationOverview } from
  "@/app/automation/automation-overview";
import {
  AutomationDone, AutomationWaiting, AutomationWatching,
} from "@/app/automation/AutomationSections";
import { ErrorNotice } from "@/components/ui";
import { PREPARED_COPY } from "./prepared-copy";

function ZoneHeading({ id, title, what }: {
  id: string; title: string; what: string;
}) {
  return (
    <div>
      <h2 id={id} className="text-xl font-bold">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{what}</p>
    </div>
  );
}

export default function PreparedRoom({ dict, lang, agentOn, automationOn }: {
  dict: Dict;
  lang: Lang;
  agentOn: boolean;
  automationOn: boolean;
}) {
  const copy = PREPARED_COPY[lang];
  const [refreshKey, setRefreshKey] = useState(0);
  const automation = useAutomationOverview(automationOn);
  const { data, error, stale, notice, busy, loading, act, retry } =
    automation;
  const retryBusy = loading || busy !== null;
  const automationWaitingEmpty = automationOn && data !== null &&
    data.counts.waitingApproval === 0 && data.counts.openInbox === 0;

  return (
    <div className="mt-6">
      <nav aria-label={copy.title} className="flex flex-wrap gap-2">
        {([
          ["waiting", copy.waiting],
          ["watching", copy.watching],
          ["done", copy.done],
        ] as const).map(([id, label]) => (
          <a
            key={id} href={`#${id}`}
            className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold"
          >
            {label}
          </a>
        ))}
      </nav>

      {automationOn && data === null && error && !stale && (
        <ErrorNotice
          title={dict.loadFailedTitle} reason={dict.loadFailedWhy}
          onRetry={retry} retryBusy={retryBusy}
        />
      )}
      {automationOn && data !== null && error && !stale && (
        <p className="mt-6 text-sm font-semibold" role="alert">
          {dict.error}
        </p>
      )}
      {automationOn && stale && (
        <ErrorNotice
          title={dict.error} reason={dict.loadFailedWhy}
          onRetry={retry} retryBusy={retryBusy}
        />
      )}
      {automationOn && notice && (
        <p className="mt-6 text-sm font-semibold" role="status">
          {notice}
        </p>
      )}
      {automationOn && data === null && !error && !stale && (
        <p className="mt-6 text-sm chrome-ink-2" role="status">
          {dict.loading}
        </p>
      )}

      <section
        id="waiting" data-prepared-zone="waiting"
        className="mt-10 scroll-mt-24 space-y-6"
        aria-labelledby="prepared-waiting-title"
      >
        <ZoneHeading
          id="prepared-waiting-title"
          title={copy.waiting} what={copy.waitingWhat}
        />
        {agentOn && (
          <ApprovalsPanel dict={dict} lang={lang} refreshKey={refreshKey} hideTitle />
        )}
        {automationOn && data && (
          <AutomationWaiting
            dict={dict} lang={lang} data={data} busy={busy} act={act}
          />
        )}
        {automationWaitingEmpty && (
          <p className="text-sm leading-relaxed chrome-ink-2">
            {dict.automationInboxEmpty}
          </p>
        )}
      </section>

      <section
        id="watching" data-prepared-zone="watching"
        className="mt-12 scroll-mt-24 space-y-6"
        aria-labelledby="prepared-watching-title"
      >
        <ZoneHeading
          id="prepared-watching-title"
          title={copy.watching} what={copy.watchingWhat}
        />
        {agentOn && (
          <>
            <ul className="flex flex-wrap gap-2" aria-label={agentCopy[lang].capabilitiesTitle}>
              {Object.values(agentCopy[lang].capabilities).map((card) => (
                <li
                  key={card.title}
                  className="chrome-card rounded-full px-4 py-2 text-sm font-semibold"
                >
                  {card.title}
                </li>
              ))}
            </ul>
            <AgentSurface
              dict={dict} lang={lang} part="watching"
              onProposed={() => setRefreshKey((key) => key + 1)}
            />
          </>
        )}
        {automationOn && data && (
          <AutomationWatching
            dict={dict} lang={lang} data={data} busy={busy} act={act}
          />
        )}
      </section>

      <section
        id="done" data-prepared-zone="done"
        className="mt-12 scroll-mt-24 space-y-6"
        aria-labelledby="prepared-done-title"
      >
        <ZoneHeading
          id="prepared-done-title" title={copy.done} what={copy.doneWhat}
        />
        {agentOn && <AgentSurface dict={dict} lang={lang} part="done" />}
        {automationOn && data && (
          <AutomationDone
            dict={dict} lang={lang} data={data} busy={busy} act={act}
          />
        )}
      </section>

      {automationOn && (
        <p className="mt-12 text-sm leading-relaxed chrome-ink-2">
          {copy.integrationsWhat}{" "}
          <Link
            href="/settings/integrations"
            className="font-semibold underline"
          >
            {copy.integrations}
          </Link>
        </p>
      )}
    </div>
  );
}
