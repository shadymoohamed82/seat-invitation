"use client";

/**
 * Studio live guest preview — the one distinct element, and
 * (S-B one editor) the REAL guest renderer, never a second
 * fake markup that can drift from what guests open — and since
 * Slice D, touchable: the host taps the seal/object open exactly
 * as a guest, and on the non-wedding worlds taps a part to edit
 * it (existing onPreviewTap; the wedding ceremony has no such
 * prop yet, so wedding promises opening only). The draft
 * becomes the same film document publish saves (studioFilm);
 * wedding renders WeddingCeremony, the other launch
 * occasions render OccasionCeremony — exactly the components
 * the editor preview and the guest link use. Sample names/date
 * stand in until the host types theirs. Waheed: names first
 * (emotion), per-world palette from S-A tokens inside the
 * renderer, calm real photo, no price/lock/registration, no
 * internal copy, no mascot on the formal guest face.
 */
import { useLang } from "@/components/LanguageProvider";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import { studioFilm, studioPreviewEvent } from "@/lib/shared/studio-draft";
import { guestDesignForPattern } from "@/lib/shared/design-studio";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
  occasionRichFromFeed,
} from "@/lib/shared/ceremony-feed";
import { DEFAULT_EVENT_THEME } from "@/lib/types";
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import OccasionCeremony from "@/components/invite/OccasionCeremony";
import WeddingCeremony from "@/components/invite/WeddingCeremony";

export default function StudioPreview({
  draft,
  sampleName,
  onPreviewTap,
  guestTest = false,
}: {
  draft: StudioDraft;
  sampleName: string;
  /** Tap a part of the opened invitation → edit that part. */
  onPreviewTap: (part: PreviewPart) => void;
  /** Reply-as-guest test (Design42): the same guest renderer,
   *  sealed-first, with the real reply verb landing on the
   *  labelled test reply below — and part tap-to-edit OFF, so
   *  the organizer walks it exactly as a guest. Edit mode keeps
   *  no reply verb at all (no fake reply competes with editing).
   *  Nothing is saved or sent in either mode. */
  guestTest?: boolean;
}) {
  const { dict, lang } = useLang();
  const event = studioPreviewEvent(draft, sampleName);
  // Preview-only copy: the film guests will read, switched on so
  // the ceremony shows; publish saves the draft's own film.
  const film = { ...studioFilm(draft), enabled: true };
  const patternDesign = guestDesignForPattern(draft.patternId);

  return (
    <figure
      aria-label={dict.editorPreview}
      data-studio-preview={draft.occasion}
      className="mx-auto w-full max-w-sm"
    >
      <figcaption className="flex flex-col px-5 py-2 text-center">
        <span className="eyebrow chrome-ink-2">{dict.editorPreview}</span>
        <span className="mt-1 text-xs leading-relaxed opacity-70">
          {guestTest
            ? dict.studioGuestTestWhat
            : draft.occasion === "wedding"
              ? dict.studioPreviewOpenHint
              : dict.studioPreviewTapHint}
        </span>
      </figcaption>
      {/* Touchable: the real guest page — tap the seal/object
          open as a guest, tap a part to edit it. The reply verb
          exists only in guest-test mode, landing on the labelled
          test reply; edit mode passes none, so no fake reply
          competes with the one open step. */}
      {/* No arch well around the arch card: one keyline. */}
      <div>
        {draft.occasion === "wedding" ? (
          // T1 parity: the published wedding page itself,
          // sealed-first — tap the seal exactly as guests do.
          <WeddingCeremony
            event={event}
            venue={null}
            theme={DEFAULT_EVENT_THEME}
            rich={(() => {
              const feed = ceremonyFeedFromFilm(
                film,
                draft.occasion,
                patternDesign ?? undefined,
              );
              return feed ? localizeCeremonyFeed(feed, lang) : undefined;
            })()}
            alwaysSealed
            replyHref={guestTest ? "#studio-guest-test-reply" : undefined}
          />
        ) : (
          <OccasionCeremony
            event={event}
            venue={null}
            rich={(() => {
              const feed = ceremonyFeedFromFilm(
                film,
                draft.occasion,
                patternDesign ?? undefined,
              );
              return feed
                ? occasionRichFromFeed(localizeCeremonyFeed(feed, lang))
                : undefined;
            })()}
            alwaysSealed
            replyHref={guestTest ? "#studio-guest-test-reply" : undefined}
            onPreviewTap={guestTest ? undefined : onPreviewTap}
          />
        )}
      </div>
    </figure>
  );
}
