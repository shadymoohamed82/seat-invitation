"use client";

/**
 * Guest view sample (shape S7, plan §4.5) — the invitation as
 * guests see it, one tap from the couple hub, with the couple's
 * own names/date/place. It renders the REAL ceremony (seal tap,
 * photos/programme/music feed, hall moment when a hall is on)
 * from the same public payload the guest link reads — never a
 * static screenshot, never sample names.
 *
 * It is a sample, and says so: badge on top, reply area labelled
 * and inert. Nothing is recorded — no open beacon, no register
 * call, no guest data read — so checking your own invitation
 * never inflates opens or pollutes replies, and it works the
 * same in private-link and closed-link modes where the real
 * general link would refuse. Formal guest surface: no assistant
 * companion here, ever.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ErrorNotice, Skeleton, ThemeToggle } from "@/components/ui";
import identity from "@/components/identity33/identity.module.css";
import { effectiveTheme } from "@/lib/types";
import type { Event, Venue } from "@/lib/types";
import { venueName } from "@/lib/i18n-client";
import { HUB_COPY } from "@/lib/shared/couple-hub";
import {
  localizeCeremonyFeed,
  occasionRichFromFeed,
  type CeremonyFeed,
} from "@/lib/shared/ceremony-feed";
import WeddingFilmSection, { EnvelopeSkeleton } from "@/components/wedding-film/WeddingFilmSection";
import type { WeddingPhase } from "@/lib/shared/wedding-film";
import WeddingCeremony from "./WeddingCeremony";
import OccasionCeremony from "./OccasionCeremony";
import InvitationMasthead from "./InvitationMasthead";
import HallInviteMoment from "./HallInviteMoment";
import { isOccasionCeremony } from "./occasion-ceremony-logic";

export default function GuestViewSample({ eventId, embedded = false }: { eventId: string; embedded?: boolean }) {
  const { lang, dict } = useLang();
  const { resolvedTheme } = useTheme();
  const t = (k: keyof typeof HUB_COPY) => HUB_COPY[k][lang];
  const [event, setEvent] = useState<Event | null>(null);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [failed, setFailed] = useState(false);
  const [ceremonyFeed, setCeremonyFeed] = useState<CeremonyFeed | null>(null);
  const [filmPhase, setFilmPhase] = useState<WeddingPhase | null>(null);
  const [filmKnown, setFilmKnown] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    fetch(`/api/events/${eventId}/public`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("load");
        return r.json();
      })
      .then((d) => {
        const isRecord = (v: unknown): v is Record<string, unknown> =>
          !!v && typeof v === "object" && !Array.isArray(v);
        if (!isRecord(d?.event) || typeof d.event.id !== "string") {
          throw new Error("load shape");
        }
        setEvent(d.event as Event);
        setVenue(isRecord(d.venue) ? d.venue as Venue : null);
      })
      .catch(() => setFailed(true));
  }, [eventId]);

  if (failed) {
    return (
      <main className="mx-auto max-w-xl px-4 pt-16">
        <ErrorNotice title={dict.loadFailedTitle} reason={dict.loadFailedWhy}
          action={dict.loadFailedNext} />
        <p className="mt-4 text-center">
          <Link href={`/events/${eventId}`} className="font-semibold underline">
            {t("backToHub")}
          </Link>
        </p>
      </main>
    );
  }
  if (!event) {
    return (
      <main className="mx-auto max-w-xl px-4 pt-16" aria-busy="true">
        <Skeleton className="mx-auto h-14 w-72 rounded-2xl" />
        <Skeleton className="mx-auto mt-4 h-4 w-56 rounded-2xl" />
      </main>
    );
  }

  const dark = resolvedTheme === "dark";
  const theme = effectiveTheme(event, venue, dark);
  const hallMoment = venue ? (
    <HallInviteMoment venue={venue} theme={theme} tables={[]} mode="view" embedded />
  ) : null;
  const wedding = event.eventType === "wedding";
  const occasion = isOccasionCeremony(event.eventType);

  return (
    <main data-guest-view-sample className={`${embedded ? "" : "min-h-screen"} ${identity.scope}`}
      style={{ background: theme.bg, color: theme.ink }}>
      <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
        {!embedded && (<div className="flex items-center justify-between gap-2">
          <Link href={`/events/${eventId}`} className="text-sm font-semibold underline">
            {t("backToHub")}
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>)}
        <p className="mt-4 text-center">
          <span className="inline-block rounded-full border px-3 py-1 text-xs font-bold"
            style={{ borderColor: `${theme.gold}88` }} data-sample-badge>
            {t("sampleBadge")}
          </span>
        </p>
        <section className="rise mt-4 text-center">
          {!wedding && !occasion && (
            <InvitationMasthead event={event} venue={venue} theme={theme} />
          )}
          {occasion && (
            <OccasionCeremony event={event} venue={venue} alwaysSealed
              rich={ceremonyFeed ? occasionRichFromFeed(localizeCeremonyFeed(ceremonyFeed, lang)) : undefined}
              replyHref="#sample-reply" onOpened={() => setOpened(true)} />
          )}
          {occasion && opened && venue && (
            <HallInviteMoment venue={venue} theme={theme} tables={[]} mode="view" />
          )}
          {wedding && filmKnown && !filmPhase && (
            <WeddingCeremony event={event} venue={venue} theme={theme} alwaysSealed
              rich={ceremonyFeed ? localizeCeremonyFeed(ceremonyFeed, lang) : undefined}
              replyHref="#sample-reply" onOpened={() => setOpened(true)}
              hallMoment={hallMoment} />
          )}
          {wedding && !filmKnown && <EnvelopeSkeleton theme={theme} />}
          <WeddingFilmSection eventId={eventId} eventName={event.name}
            eventDate={event.date} venueLine={venue ? venueName(venue, lang) : ""}
            theme={theme} onPhase={setFilmPhase} onCeremony={setCeremonyFeed}
            onKnown={() => setFilmKnown(true)} onOpened={() => setOpened(true)}
            hasVenue={venue != null} venuePhoto={venue?.photo ?? null}
            hallMoment={hallMoment} />
          {(opened || (!wedding && !occasion)) && (
            <div id="sample-reply" className="mx-auto mt-10 max-w-sm rounded-2xl border p-5"
              style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
              <p className="text-sm font-semibold">{t("sampleReply")}</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
