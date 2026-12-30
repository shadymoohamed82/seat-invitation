"use client";

/**
 * Settings -> Integrations (shape S6): the developer corner.
 * Webhook endpoints + approved notes to the organizer's own
 * program, moved out of the Prepared-for-you room unchanged —
 * same owner-scoped /api/automation actions, same exact-approval
 * binding, same delivery. Nothing leaves without approval.
 *
 * Failure honesty: a first load that fails is the load-failed
 * notice with an in-place Try again, never "Loading…" forever; a
 * refresh that fails after data (or a shown-once secret) is on
 * screen keeps everything visible and says so with the same
 * in-place retry. dict.automationError ("Reload and try again")
 * never renders here — reloading loses a shown-once secret for
 * good, so action failures use the what/why/next error triple.
 */
import type { Dict, Lang } from "@/lib/i18n-core";
import {
  AUTOMATION_TRIGGERS, useAutomationOverview,
} from "@/app/automation/automation-overview";
import { automationLabels } from "@/app/automation/AutomationSections";
import { ErrorNotice } from "@/components/ui";
import WebhookSection from "./WebhookSection";

export default function IntegrationsClient(
  { dict, lang }: { dict: Dict; lang: Lang },
) {
  const {
    data, error, stale, notice, busy, loading, act, retry,
  } = useAutomationOverview();
  const { triggerLabel } = automationLabels(dict, lang);
  const retryBusy = loading || busy !== null;
  return (
    <div className="mt-6 space-y-6">
      {data === null && error && !stale && (
        <ErrorNotice
          title={dict.loadFailedTitle} reason={dict.loadFailedWhy}
          onRetry={retry} retryBusy={retryBusy}
        />
      )}
      {data !== null && error && (
        <p className="text-sm font-semibold" role="alert">
          {`${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`}
        </p>
      )}
      {stale && (
        <ErrorNotice
          title={dict.errorTitle} reason={dict.loadFailedWhy}
          onRetry={retry} retryBusy={retryBusy}
        />
      )}
      {notice && (
        <p className="text-sm font-semibold" role="status">{notice}</p>
      )}
      {data === null && !error && !stale && (
        <p className="text-sm chrome-ink-2" role="status">{dict.loading}</p>
      )}
      {data && (
        <WebhookSection
          dict={dict} lang={lang} webhooks={data.webhooks}
          triggers={AUTOMATION_TRIGGERS} triggerLabel={triggerLabel}
          busy={busy} act={act}
        />
      )}
    </div>
  );
}
