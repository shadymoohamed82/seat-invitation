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
import { ThemeToggle } from "@/components/ui";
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
import { InviteLoadingSkeleton, StateBody, StateFrame } from "./InviteFlowStates";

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
      <StateFrame title={dict.loadFailedTitle}>
        <StateBody>{dict.loadFailedWhy}</StateBody>
        <p className="mt-2 text-[15px] font-semibold">{dict.loadFailedNext}</p>
        <p className="mt-6">
          <Link href={`/events/${eventId}`} className="inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4">
            {t("backToHub")}
          </Link>
        </p>
      </StateFrame>
    );
  }
  if (!event) {
    return <InviteLoadingSkeleton />;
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
          <Link href={`/events/${eventId}`} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4">
            {t("backToHub")}
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>)}
        <p className="mt-4 text-center">
          <span className="inline-block rounded-full border bg-[var(--chrome-surface)] px-2.5 py-1 text-xs font-bold"
            style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }} data-sample-badge>
            {t("sampleBadge")}
          </span>
        </p>
        <section className="rise mt-4 text-center">
          {!wedding && !occasion && (
            <InvitationMasthead namesHeadingLevel={2} event={event} venue={venue} theme={theme} replyHref="#sample-reply" />
          )}
          {occasion && (
            <OccasionCeremony namesHeadingLevel={2} event={event} venue={venue} alwaysSealed
              rich={ceremonyFeed ? occasionRichFromFeed(localizeCeremonyFeed(ceremonyFeed, lang)) : undefined}
              replyHref="#sample-reply" onOpened={() => setOpened(true)} />
          )}
          {occasion && opened && venue && (
            <HallInviteMoment venue={venue} theme={theme} tables={[]} mode="view" />
          )}
          {wedding && filmKnown && !filmPhase && (
            <WeddingCeremony namesHeadingLevel={2} event={event} venue={venue} theme={theme} alwaysSealed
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
            <div id="sample-reply" className="card mx-auto mt-10 max-w-sm scroll-mt-6 p-5 text-start">
              <p className="eyebrow chrome-accent-strong">{dict.invitationReplyVerb}</p>
              <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">{t("sampleReply")}</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
