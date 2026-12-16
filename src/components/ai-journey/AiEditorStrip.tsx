"use client";
/**
 * The assistant, named where the words are written (Slice C) — one
 * calm strip in the invitation editor and in settings, offering the
 * drafts that belong to that surface: invitation words, the story,
 * a programme suggestion, a thank-you, and (where organizer query
 * is real) asking about the guests. Each entry opens the one
 * existing panel with that exact chip; the draft lands in its field
 * only on the host's approve tap there. No second assistant, no new
 * endpoint, nothing ever sent.
 *
 * Visibility is the server's verdict from the same panel context
 * the floating icon uses: deputy/anonymous/stale scope renders
 * nothing; the demo gets writing only. Context is honest: a filled
 * story/programme is offered as a rewrite, an empty one as a write.
 * Waheed: emotion first (the words lead), calm chrome with one gold
 * accent, choice diet — at most four entries, one next step each.
 */
import { useLang } from "@/components/LanguageProvider";
import { useAiAssistant } from "@/lib/ai-panel-context";
import {
  aiEditorEntries,
  type AiEditorEntryKind,
  type AiEditorVariant,
} from "@/lib/shared/ai-editor";

export default function AiEditorStrip({
  eventId,
  variant,
  storyFilled = false,
  programmeFilled = false,
}: {
  eventId: string;
  variant: AiEditorVariant;
  storyFilled?: boolean;
  programmeFilled?: boolean;
}) {
  const ai = useAiAssistant();
  const { dict } = useLang();
  const ctx = ai.panelContext;
  const reg = ai.registration;
  const scopeMatches = Boolean(
    reg && reg.pageKind === "settings" && reg.eventId === eventId,
  );
  const entries = aiEditorEntries({
    variant,
    visible: Boolean(ctx?.visible && scopeMatches),
    isDemo: ctx?.isDemo,
    capabilities: ctx?.capabilities,
  });
  if (entries.length === 0) return null;

  const chipFor = (kind: AiEditorEntryKind): string =>
    kind === "invitation"
      ? dict.aiPanelChipSettingsInvitation
      : kind === "story"
        ? storyFilled
          ? dict.aiPanelChipEditorStoryRewrite
          : dict.aiPanelChipEditorStory
        : kind === "programme"
          ? programmeFilled
            ? dict.aiPanelChipEditorProgrammeImprove
            : dict.aiPanelChipEditorProgramme
          : kind === "thank-you"
            ? dict.aiPanelChipSettingsThankYou
            : dict.aiJourneyQueryChip;
  const labelFor = (kind: AiEditorEntryKind): string =>
    kind === "ask" ? dict.aiJourneyQueryLabel : chipFor(kind);

  return (
    <section
      data-ai-editor-strip={variant}
      aria-label={dict.aiJourneyTitle}
      className="mt-4 rounded-2xl border p-4"
      style={{
        background: "var(--chrome-surface)",
        borderColor: "var(--chrome-line)",
        color: "var(--chrome-ink)",
      }}
    >
      <h3 className="text-sm font-bold">{dict.aiJourneyTitle}</h3>
      <p className="mt-1 text-xs leading-relaxed chrome-ink-2">
        {dict.aiEditorStripWhat}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {entries.map((kind) => (
          <button
            key={kind}
            type="button"
            className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold"
            onClick={() => {
              ai.openPanel();
              ai.sendChip(chipFor(kind));
            }}
          >
            {labelFor(kind)}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed chrome-ink-2">
        {dict.aiJourneyNote}
      </p>
    </section>
  );
}
