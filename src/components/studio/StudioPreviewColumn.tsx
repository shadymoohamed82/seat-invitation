"use client";

/**
 * Studio preview column (Design42) — the guest page beside the
 * editor, plus the reply-as-guest test toggle. Edit mode: tap
 * the object open, tap a part to edit it. Guest-test mode: the
 * same renderer sealed-first with the real reply verb landing
 * on the labelled test reply below (records nothing, sends
 * nothing), part-editing off — the organizer walks it exactly
 * as a guest. Switching world or starting the test re-seals the
 * object (key), so every world is met closed, as guests meet it.
 */
import { useLang } from "@/components/LanguageProvider";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import StudioPreview from "./StudioPreview";
import StudioGuestTest from "./StudioGuestTest";

export default function StudioPreviewColumn({
  draft,
  sampleName,
  welcomeOpen,
  guestTest,
  testRun,
  onToggleGuestTest,
  onRestartTest,
  onPreviewTap,
}: {
  draft: StudioDraft;
  sampleName: string;
  welcomeOpen: boolean;
  guestTest: boolean;
  testRun: number;
  onToggleGuestTest: () => void;
  onRestartTest: () => void;
  onPreviewTap: (part: PreviewPart) => void;
}) {
  const { dict } = useLang();
  const testing = guestTest && !welcomeOpen;
  return (
    <div id="studio-preview" className="order-first scroll-mt-6 lg:order-none">
      <div className="lg:sticky lg:top-6">
        {!welcomeOpen && (
          <div className="mb-2 text-center">
            <button
              type="button"
              aria-pressed={guestTest}
              data-studio-guest-test-toggle
              onClick={onToggleGuestTest}
              className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold"
            >
              {guestTest ? dict.studioGuestTestBack : dict.studioGuestTest}
            </button>
          </div>
        )}
        <StudioPreview
          key={`${draft.occasion}-${testing ? `test-${testRun}` : "edit"}`}
          draft={draft}
          sampleName={sampleName}
          onPreviewTap={onPreviewTap}
          guestTest={testing}
        />
        {testing && <StudioGuestTest onRestart={onRestartTest} />}
      </div>
    </div>
  );
}
