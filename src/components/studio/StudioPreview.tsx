"use client";

/**
 * Studio live guest preview — the one distinct element, and
 * (S-B one editor) the REAL guest renderer, never a second
 * fake markup that can drift from what guests open — and since
 * Slice D, touchable: the host taps the seal/object open exactly
 * as a guest, then taps a part to edit it — every world,
 * wedding included (Design43 onPreviewTap parity; the sealed
 * object itself still only opens, exactly as published). The draft
 * becomes the same film document publish saves (studioFilm);
 * wedding renders WeddingCeremony, the other launch
 * occasions render OccasionCeremony — exactly the components
 * the editor preview and the guest link use. Sample names/date
 * stand in until the host types theirs. Waheed: names first
 * (emotion), per-world palette from S-A tokens inside the
 * renderer, calm real photo, no price/lock/registration, no
 * internal copy, no mascot on the formal guest face.
 */
import { useTheme } from "next-themes";
import { useLang } from "@/components/LanguageProvider";
import type { StudioDraft } from "@/lib/shared/studio-draft";
import { studioFilm, studioPreviewEvent } from "@/lib/shared/studio-draft";
import { guestDesignForPattern } from "@/lib/shared/design-studio";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
  occasionRichFromFeed,
} from "@/lib/shared/ceremony-feed";
import { DEFAULT_EVENT_THEME, toDarkTheme } from "@/lib/types";
import type { PreviewPart } from "@/lib/shared/invitation-editor";
import OccasionCeremony from "@/components/invite/OccasionCeremony";
import { STUDIO_COPY } from "./studio-copy";
import { studioSampleStandIns } from "./studio-flow";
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
  const { resolvedTheme } = useTheme();
  // Preview truth (Invite35): the incoming theme only decides
  // the viewer's dark derivation, exactly as on the guest page
  // (useInviteFlow effectiveTheme). A fixed light theme showed
  // hosts a light invitation their dark-mode guests never see.
  // The design's own palette rides the feed (catalogueGuestDesign
  // / pattern), and venue stays null honestly: a studio draft has
  // no venue — the host's place words ride mapQuery/locationNote,
  // same as the published no-hall event.
  const incomingTheme = resolvedTheme === "dark"
    ? toDarkTheme(DEFAULT_EVENT_THEME)
    : DEFAULT_EVENT_THEME;
  const event = studioPreviewEvent(draft, sampleName);
  // Preview-only copy: the film guests will read, switched on so
  // the ceremony shows; publish saves the draft's own film.
  const film = { ...studioFilm(draft), enabled: true };
  const patternDesign = guestDesignForPattern(draft.patternId);
  const copy = STUDIO_COPY[lang];
  const standIns = studioSampleStandIns(draft);
  const sampleNote = standIns.length === 2
    ? copy.sampleBoth
    : standIns[0] === "names" ? copy.sampleNames
    : standIns[0] === "date" ? copy.sampleDate
    : null;

  return (
    <figure
      aria-label={dict.editorPreview}
      data-studio-preview={draft.occasion}
      className="mx-auto w-full max-w-[15.5rem] sm:max-w-sm"
    >
      {/* One calm caption line (P1-B): eyebrow + hint share the
          row so the sealed names sit fully above the fixed
          teddy/pill row at the phone fold. */}
      <figcaption className="flex flex-wrap items-baseline justify-start gap-x-2 gap-y-1 px-1 py-1 text-start">
        <span className="sys-small font-extrabold">{dict.editorPreview}</span>
        <span className="sys-small sys-muted hidden sm:inline">
          {guestTest
            ? dict.studioGuestTestWhat
            : dict.studioPreviewTapHint}
        </span>
        {sampleNote && (
          <span data-studio-sample-note className="sys-small rounded-full border border-[var(--sys-line)] bg-[var(--sys-surface)] px-2.5 py-0.5 font-bold">
            {sampleNote}
          </span>
        )}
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
          <WeddingCeremony namesHeadingLevel={2}
            event={event}
            venue={null}
            theme={incomingTheme}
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
            onPreviewTap={guestTest ? undefined : onPreviewTap}
          />
        ) : (
          <OccasionCeremony namesHeadingLevel={2}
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
