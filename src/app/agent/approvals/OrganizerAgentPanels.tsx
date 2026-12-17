"use client";

/**
 * The organizer's assistant surface, in the order a person
 * thinks: ask for a change to be prepared, decide what is
 * waiting, read how the event is doing. One clear next step at
 * a time; nothing here sends, executes or decides for the
 * organizer. The analytics panel renders only when an analysis
 * is supplied (see AnalyticsPanel's wiring note).
 */
import { useState } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import type { EventAnalytics } from "@/lib/shared/analytics-intelligence";
import AnalyticsPanel from "./AnalyticsPanel";
import ApprovalsPanel from "./ApprovalsPanel";
import ProposePanel from "./ProposePanel";

export default function OrganizerAgentPanels({ dict, lang, analysis }: {
  dict: Dict;
  lang: Lang;
  analysis?: EventAnalytics | null;
}) {
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <div className="mt-8 space-y-6">
      <ProposePanel
        dict={dict}
        onProposed={() => setRefreshKey((key) => key + 1)}
      />
      <ApprovalsPanel dict={dict} lang={lang} refreshKey={refreshKey} />
      <AnalyticsPanel dict={dict} lang={lang} analysis={analysis ?? null} />
    </div>
  );
}
