"use client";

/**
 * Wedding sample rendering (slice A, mounted in the merged fix):
 * the real ceremony, walked with sample data only — nothing
 * fetched, posted or saved. The templates sample mounts this as
 * its invitation step inside the wedding world frame (badge rides
 * above it there); the photo is our own representative imagery
 * under the sample badge, never passed off as a couple.
 * Programme/music show what the couple's opt-ins add; a real
 * invitation without them recomposes cleanly (ceremony-logic).
 * Always sealed: the seal tap is the showcase, so it replays on
 * every visit instead of being remembered away. The design the
 * visitor picks in the catalogue below the frame rethemes this
 * exact ceremony, as it would their guests' link.
 */
import { useTheme } from "next-themes";
import { useLang } from "@/components/LanguageProvider";
import { DEFAULT_EVENT_THEME, toDarkTheme } from "@/lib/types";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";
import {
  resolveWeddingDesign,
  type WeddingDesignId,
} from "@/lib/shared/wedding-design";
import type { Event, Venue } from "@/lib/types";
import WeddingCeremony from "./WeddingCeremony";

export default function WeddingSampleCeremony({
  designId,
  onOpened,
  onReply,
}: {
  designId?: WeddingDesignId;
  onOpened?: () => void;
  /** Reply verb inside the world -> sample reply step. */
  onReply?: () => void;
}) {
  const { dict } = useLang();
  const { resolvedTheme } = useTheme();
  const design = resolveWeddingDesign(designId ?? "arch-ivory");
  // Dark parity (Invite35 union): the incoming theme only decides
  // the viewer's dark derivation, exactly as on the guest page
  // (useInviteFlow effectiveTheme) and in StudioPreview — the
  // design's own palette rides rich.designId and designThemeFor
  // derives it dark for a dark-mode viewer (night worlds exact).
  // Passing design.theme here pinned the sample light forever.
  const incomingTheme = resolvedTheme === "dark"
    ? toDarkTheme(DEFAULT_EVENT_THEME)
    : DEFAULT_EVENT_THEME;
  const event = {
    id: "sample-wedding",
    name: dict.sampleNameWedding,
    date: "2027-06-18T19:00:00",
    inviteText: null,
    eventType: "wedding",
  } as Event;
  // One source: the sample hall IS the Grand Hall identity record,
  // so the card copy and this ceremony can never name different
  // halls again (CI244/CI250 — a hardcoded name drifted twice).
  const grand = HALL_IDENTITIES.find((h) => h.id === "grand-hall")!;
  const venue = {
    id: grand.id,
    name: grand.nameEN,
    city: grand.cityEN,
    photo: null,
  } as Venue;
  return (
    <div data-wedding-sample-ceremony>
      <WeddingCeremony namesHeadingLevel={2}
        event={event}
        venue={venue}
        theme={incomingTheme}
        onOpened={onOpened}
        onReplyClick={onReply}
        alwaysSealed
        rich={{
          // No stock empty-hall hero: the sample opens on the
          // world's authored no-photo scene (pressed flower /
          // arch / horizon), exactly what a couple without a
          // photo publishes. Their own photo replaces it.
          photos: [],
          programme: [
            { time: "19:00", label: dict.ceremonySampleArrival },
            { time: "19:30", label: dict.ceremonySampleZaffa },
            { time: "21:00", label: dict.ceremonySampleDinner },
            { time: "23:00", label: dict.ceremonySampleCake },
          ],
          musicSrc: "/music/golden-hour.mp3",
          designId: design.id,
        }}
      />
    </div>
  );
}
