"use client";

/**
 * Occasion sample rendering (slice B): the real ceremony for each
 * of the six occasions, walked with sample data only — nothing
 * fetched, posted or saved. The photo is our own representative
 * imagery under the sample badge, never passed off as the host's.
 * Programme/music show what the host's opt-ins add (katb-kitab
 * stays silent by default — dignity before spectacle); a real
 * invitation without them recomposes cleanly. Always closed: the
 * tap is the showcase, so it replays on every visit.
 *
 * Dark parity (Invite35 union): the occasion worlds are material
 * objects (Rose Garden dawn, Party Poster sunset, Violet
 * Academic night) exact in both modes — the guest ceremony
 * itself takes no viewer-dark derivation, so the sample invents
 * none either; sample and guest link render the identical
 * palette. (The wedding sample differs: its guest page derives
 * light designs dark, so WeddingSampleCeremony follows suit.)
 */
import { useLang } from "@/components/LanguageProvider";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import type { Dict } from "@/lib/i18n-core";
import type { Event, Venue } from "@/lib/types";
import OccasionCeremony from "./OccasionCeremony";
import type { OccasionCeremonyKey } from "./occasion-ceremony-logic";

// Dates are NOT restated here: each sample moment is the world's
// sampleAt (occasion-worlds), the same instant the gallery card
// displays and counts down to — one source, never a mismatch.
const SAMPLE: Record<
  OccasionCeremonyKey,
  { nameKey: keyof Dict; music: boolean }
> = {
  engagement: { nameKey: "sampleNameEngagement", music: true },
  "katb-kitab": { nameKey: "sampleNameKatbKitab", music: false },
  henna: { nameKey: "sampleNameHenna", music: true },
  birthday: { nameKey: "sampleNameBirthday", music: true },
  graduation: { nameKey: "sampleNameGraduation", music: true },
  "baby-shower": { nameKey: "sampleNameBabyShower", music: false },
};

export default function OccasionSampleCeremony({
  occasion,
  onOpened,
  onReply,
}: {
  occasion: OccasionCeremonyKey;
  onOpened?: () => void;
  /** Reply verb inside the world -> sample reply step. */
  onReply?: () => void;
}) {
  const { dict } = useLang();
  const sample = SAMPLE[occasion];
  const world = OCCASION_WORLDS[occasion];
  const event = {
    id: `sample-${occasion}`,
    name: dict[sample.nameKey],
    date: world.sampleAt ?? "2027-06-11T20:00:00+03:00",
    inviteText: dict[world.inviteKey],
    eventType: occasion,
  } as Event;
  const venue = {
    id: `sample-venue-${occasion}`,
    name: dict[world.venueKey],
    city: "",
    photo: null,
  } as Venue;
  const programme = world.programmeKeys.map((key) => {
    const [time, ...rest] = dict[key].split("·").map((part) => part.trim());
    return rest.length > 0
      ? { time, label: rest.join(" · ") }
      : { time: "", label: time };
  });
  return (
    <div data-occasion-sample-ceremony={occasion}>
      <OccasionCeremony namesHeadingLevel={2}
        event={event}
        venue={venue}
        onOpened={onOpened}
        onReplyClick={onReply}
        alwaysSealed
        rich={{
          // One authored scene photo; sample honesty is chrome
          // below the art, never a caption printed on it, and the
          // shared empty-hall photo never fronts an occasion.
          photos: [{ src: `/imagery/${occasion}.jpg` }],
          programme,
          musicSrc: sample.music ? "/music/golden-hour.mp3" : null,
        }}
      />
    </div>
  );
}
