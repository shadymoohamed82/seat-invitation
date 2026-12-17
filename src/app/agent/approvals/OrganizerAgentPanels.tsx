"use client";

/**
 * The organizer's assistant surface, in the order a person
 * thinks: ask for a change to be prepared, decide what is
 * waiting, read how the event is doing. One clear next step at
 * a time; nothing here sends, executes or decides for the
 * organizer. The analytics section reads the chosen own event
 * through the owner-scoped analytics route (AnalyticsLoader)
 * and renders nothing when the account has no events.
 */
import { useState } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import AnalyticsLoader from "./AnalyticsLoader";
import ApprovalsPanel from "./ApprovalsPanel";
import ProposePanel from "./ProposePanel";

export default function OrganizerAgentPanels({ dict, lang }: {
  dict: Dict;
  lang: Lang;
}) {
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <div className="mt-8 space-y-6">
      <ProposePanel
        dict={dict}
        onProposed={() => setRefreshKey((key) => key + 1)}
      />
      <ApprovalsPanel dict={dict} lang={lang} refreshKey={refreshKey} />
      <AnalyticsLoader dict={dict} lang={lang} />
    </div>
  );
}
