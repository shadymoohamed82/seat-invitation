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
import type { ReactNode } from "react";

export default function StudioPreviewColumn({
  draft,
  sampleName,
  guestTest,
  testRun,
  onToggleGuestTest,
  onRestartTest,
  onPreviewTap,
  children,
}: {
  draft: StudioDraft;
  sampleName: string;
  guestTest: boolean;
  testRun: number;
  onToggleGuestTest: () => void;
  onRestartTest: () => void;
  onPreviewTap: (part: PreviewPart) => void;
  /** Defaults dials beside the canvas — reversible in place. */
  children?: ReactNode;
}) {
  const { dict } = useLang();
  const testing = guestTest;
  return (
    <div id="studio-preview" className="order-first scroll-mt-6 lg:order-none">
      <div className="lg:sticky lg:top-6">
        {/* REC-1 P1-B: the sealed preview is the one distinct
            element at the fold — it comes first, names visible,
            and the guest-test choice follows it instead of
            competing above it (choice diet, Waheed). */}
        <StudioPreview
          key={`${draft.occasion}-${testing ? `test-${testRun}` : "edit"}`}
          draft={draft}
          sampleName={sampleName}
          onPreviewTap={onPreviewTap}
          guestTest={testing}
        />
        <div className="mt-3 text-center">
          <button
            type="button"
            aria-pressed={guestTest}
            data-studio-guest-test-toggle
            onClick={onToggleGuestTest}
            className="btn-secondary"
          >
            {guestTest ? dict.studioGuestTestBack : dict.studioGuestTest}
          </button>
        </div>
        {testing && <StudioGuestTest onRestart={onRestartTest} />}
        {/* Persona-true defaults beside the canvas, always
            visible and reversible — not buried in Share. */}
        {children}
      </div>
    </div>
  );
}
