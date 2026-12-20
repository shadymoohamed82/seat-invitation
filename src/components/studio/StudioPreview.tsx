"use client";

/**
 * Studio live guest preview — the one distinct element, and
 * (S-B one editor) the REAL guest renderer, never a second
 * fake markup that can drift from what guests open. The draft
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
import OccasionCeremony from "@/components/invite/OccasionCeremony";
import WeddingCeremony from "@/components/invite/WeddingCeremony";

export default function StudioPreview({
  draft,
  sampleName,
}: {
  draft: StudioDraft;
  sampleName: string;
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
      <figcaption className="px-5 py-2 text-center text-[11px] font-bold uppercase tracking-[0.18em] chrome-ink-2">
        {dict.editorPreview}
      </figcaption>
      {/* Inert: the real guest page, but no choices inside the
          preview compete with the one open step. */}
      <div className="editor-preview-well" inert aria-hidden="true">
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
          />
        )}
      </div>
    </figure>
  );
}
