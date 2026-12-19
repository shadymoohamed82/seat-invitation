"use client";
/**
 * The assistant, named in the journey (Slice J) — one calm strip on
 * account home and on the event dashboard, above the work, saying
 * in plain words what the assistant can do here: tonight's producer
 * verb (only when a real count exists), create an event by talking,
 * ask about your guests, write a draft. Each entry opens the one
 * existing panel with that exact chip, or jumps to the section that
 * owns the verb — no second assistant, no new endpoint, and nothing
 * is ever sent: drafts wait for the host's own tap, as before.
 *
 * Visibility is the server's verdict, read from the same panel
 * context the floating icon uses: deputy/anonymous/stale scope
 * renders nothing; the demo gets the writing entry only.
 */
import { useLang } from "@/components/LanguageProvider";
import { useAiAssistant } from "@/lib/ai-panel-context";
import {
  aiJourneyEntries, type AiJourneyKind, type AiJourneyScope,
} from "@/lib/shared/ai-journey";

export default function AiJourneyStrip({
  scope, eventId, producerCount, producerHref,
}: {
  scope: AiJourneyScope;
  eventId?: string;
  /** Home passes its server needs count; dashboard reads the panel context. */
  producerCount?: number;
  producerHref: string;
}) {
  const ai = useAiAssistant();
  const { dict } = useLang();
  const ctx = ai.panelContext;
  const reg = ai.registration;
  const scopeMatches = Boolean(
    reg && reg.pageKind === scope &&
    (scope === "home" ? !reg.eventId : reg.eventId === eventId),
  );
  const entries = aiJourneyEntries({
    scope,
    visible: Boolean(ctx?.visible && scopeMatches),
    isDemo: ctx?.isDemo,
    capabilities: ctx?.capabilities,
    producerCount: producerCount ?? ctx?.producerNeeds ?? 0,
  });
  if (entries.length === 0) return null;

  const chipFor = (kind: AiJourneyKind): string =>
    kind === "create"
      ? scope === "home" ? dict.aiCreateChipCreateEvent : dict.aiCreateChipCreateAnother
      : kind === "query"
        ? dict.aiJourneyQueryChip
        : scope === "home" ? dict.aiPanelChipHomeInvitation : dict.aiPanelChipDashReminder;
  const labelFor = (kind: AiJourneyKind, count: number | null): string =>
    kind === "producer"
      ? dict.aiJourneyProducer.replace("{count}", String(count ?? 0))
      : kind === "create"
        ? chipFor(kind)
        : kind === "query"
          ? dict.aiJourneyQueryLabel
          : scope === "home" ? dict.aiJourneyWritingHome : dict.aiJourneyWritingEvent;

  return (
    <section className="chrome-card mt-6 p-5" aria-label={dict.aiJourneyTitle}>
      {/* Declutter r3: assistant is summary-then-detail in
          Overview — exceptions/readiness lead, chips one tap. */}
      <details data-ai-journey-details>
      <summary className="flex min-h-11 cursor-pointer items-center">
        <span className="chrome-title text-2xl">{dict.aiJourneyTitle}</span>
      </summary>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
        {scope === "home" ? dict.aiJourneyHomeWhat : dict.aiJourneyEventWhat}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {entries.map((entry) =>
          entry.kind === "producer" ? (
            <a key={entry.kind} href={producerHref}
              className="btn-gold inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-bold">
              {labelFor(entry.kind, entry.count)}
            </a>
          ) : (
            <button key={entry.kind} type="button"
              className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold"
              onClick={() => { ai.openPanel(); ai.sendChip(chipFor(entry.kind)); }}>
              {labelFor(entry.kind, entry.count)}
            </button>
          ),
        )}
      </div>
      <p className="mt-3 text-xs leading-relaxed chrome-ink-2">{dict.aiJourneyNote}</p>
      </details>
    </section>
  );
}
