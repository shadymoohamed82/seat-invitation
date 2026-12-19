"use client";

/**
 * Settings -> Integrations (shape S6): the developer corner.
 * Webhook endpoints + approved notes to the organizer's own
 * program, moved out of the Prepared-for-you room unchanged —
 * same owner-scoped /api/automation actions, same exact-approval
 * binding, same delivery. Nothing leaves without approval.
 */
import type { Dict, Lang } from "@/lib/i18n-core";
import {
  AUTOMATION_TRIGGERS, useAutomationOverview,
} from "@/app/automation/automation-overview";
import { automationLabels } from "@/app/automation/AutomationSections";
import WebhookSection from "./WebhookSection";

export default function IntegrationsClient(
  { dict, lang }: { dict: Dict; lang: Lang },
) {
  const { data, error, notice, busy, act } = useAutomationOverview();
  const { triggerLabel } = automationLabels(dict, lang);
  return (
    <div className="mt-6 space-y-6">
      {error && (
        <p className="text-sm font-semibold" role="alert">
          {dict.automationError}
        </p>
      )}
      {notice && (
        <p className="text-sm font-semibold" role="status">{notice}</p>
      )}
      {data === null && !error && (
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
