"use client";

/**
 * Guest journey, step 1 — the cinematic invitation.
 * Monogram seal, script event name, guest name, date/time, venue, the
 * host's welcome text when set. An assigned (VIP) guest sees their
 * reserved seat here and goes straight to confirmation; everyone else
 * goes to the hall map.
 */
import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, SansDigits } from "@/components/ui";
import { formatEventTime, venueLine, venueName } from "@/lib/i18n-client";
import { resolveDisplayName } from "@/lib/shared/organizer-identity";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";
import OrganizerMark from "@/components/invite/OrganizerMark";
import WeddingFilmSection, { EnvelopeSkeleton } from "@/components/wedding-film/WeddingFilmSection";
import WeddingCeremony from "./WeddingCeremony";
import OccasionCeremony from "./OccasionCeremony";
import { isOccasionCeremony } from "./occasion-ceremony-logic";
import type { WeddingPhase } from "@/lib/shared/wedding-film";
import { localizeCeremonyFeed, occasionRichFromFeed, type CeremonyFeed } from "@/lib/shared/ceremony-feed";
import { eyebrowGold } from "@/lib/types";
import type { Event, Guest, TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import { DelayedLoading, Skeleton } from "@/components/shared/loading";
import { deriveGuestJourney } from "@/lib/shared/guest-journey";
import { guestLifecycleView } from "@/lib/shared/guest-lifecycle";
import LifecycleNotice from "./LifecycleNotice";
import type { MapNotice } from "./HallStep";

/**
 * Bundle slice A: the hall moment carries the whole seat map, and
 * only a guest whose event HAS a hall ever sees it — a no-hall
 * wedding guest must not download the twin on first load. Lazy
 * chunk, arch-shaped delayed skeleton in its place; the ceremony
 * seal above it stays static and paints first. (The general-link
 * form still imports it statically; that route is not this one.)
 */
const HallInviteMoment = dynamic(() => import("./HallInviteMoment"), {
  ssr: false,
  loading: () => (
    <DelayedLoading>
      <div aria-hidden className="mx-auto mt-6 w-full max-w-md">
        <Skeleton className="aspect-[4/5] w-full rounded-t-[999px] rounded-b-[18px]" />
      </div>
    </DelayedLoading>
  ),
});

export default function InviteScreen({
  event,
  venue,
  guest,
  seatsSummary,
  theme,
  busy,
  declineArmed,
  notice,
  onCancelDecline,
  onChooseSeat,
  onDecline,
  onDismissNotice,
  hasSeating,
  hallViewOnly = false,
  organizer,
  isDemo = false,
  demoDuplicateHref,
  tables = [],
  focusTableLabel = null,
  mySeatIds,
  onCeremonyFeed,
}: {
  event: Event;
  // Phase 3 (M3): null/undefined for a no-hall event — the venue
  // line and the photo hide when there is no venue.
  venue: Venue | null | undefined;
  guest: Guest;
  /** e.g. "T-03 · 4" or "Row C · Seat 12" — the VIP's reserved seat. */
  seatsSummary: string;
  theme: VenueTheme;
  busy: boolean;
  /** v2.5 (B): the first "Can't make it" tap arms the confirm. */
  declineArmed: boolean;
  /** Wave 6 (K3): a failed decline sets this in the hook — the
   *  confirm dialog closes, so the notice renders here, next to the
   *  decline control, instead of nowhere. Same ErrorNotice pattern
   *  as HallStep / ConfirmStep / ChangeStep. */
  notice: MapNotice | null;
  onCancelDecline: () => void;
  onChooseSeat: () => void;
  onDecline: () => void;
  onDismissNotice: () => void;
  /** Phase 3 (M3): false for a seatless event — the CTA reads
   * "Confirm attendance" and goes straight to confirm. */
  hasSeating: boolean;
  /** Persona-true hall view: hall set, seating off — the CTA
   *  offers the look ("See the hall"), confirmation follows. */
  hallViewOnly?: boolean;
  /** Step 5 (integration round, D4): true only on the demo
   * invitation — a discreet footer link lets a visitor who is
   * looking at the finished dinner start from its setup. Guests on
   * a real invitation never see it. `demoDuplicateHref` is the
   * demo's duplicate URL, passed down from InviteFlow (which owns
   * the demo check). */
  isDemo?: boolean;
  demoDuplicateHref?: string;
  /**
   * O5 (Phase 4, D3 / I-2): the event's EFFECTIVE organizer
   * identity, resolved live at read time. Null = no host line: no
   * profile, the profile switch off, the per-event hide, an
   * unclaimed event, or the demo — the invitation renders exactly
   * as it did before O5. The amendment (decision (b), 2026-12-08)
   * adds the resolved mark SMALL beside the host line
   * (OrganizerMark, h-5 w-5 — a quarter of the h-20 seal, never
   * at seal scale); the seal, the script name and the guest name
   * are untouched. Optional so older callers still typecheck —
   * absent reads as no host line.
   */
  organizer?: EffectiveOrganizerIdentity | null;
  /** Slice E: real tables + the guest's chosen table/seats, for the
   *  invitation hall moment (twin preview → tap 3D, from their seat
   *  when chosen). Absent tables + a venue = hall-view shape. */
  tables?: TableWithSeats[];
  focusTableLabel?: string | null;
  mySeatIds?: Set<string>;
  /** Design43 lane C: lift the already-fetched ceremony feed so
   *  the ticket (a later step, after this screen unmounts) can
   *  offer directions to the host's real place. No extra fetch. */
  onCeremonyFeed?: (feed: CeremonyFeed | null) => void;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  // B-INVITE: the giant gold date numeral + the stacked rest
  // (month/year, weekday + time, venue) — the same information as
  // the old one-line date, rearranged as a masthead numeral.
  const dayNumeral = date.toLocaleDateString(locale, { day: "numeric" });
  const monthYear = date.toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
  const weekday = date.toLocaleDateString(locale, { weekday: "long" });
  const timeStr = formatEventTime(date, lang);
  // B-INVITE: the chevron scrolls the page to the CTA — it reads as
  // "scroll", never as "tap here" (the CTA itself opens the map).
  const ctaRef = useRef<HTMLButtonElement>(null);
  const [filmPhase, setFilmPhase] = useState<WeddingPhase | null>(null);
  // Close-round (a): no masthead/CTA flash. A wedding link holds
  // its masthead until the film fetch settles (filmKnown) — the
  // envelope is the whole invitation from first paint. Non-weddings
  // never wait; a settled null phase never gates anything.
  const [filmKnown, setFilmKnown] = useState(false);
  const [filmOpened, setFilmOpened] = useState(false);
  const envelopeClosed =
    !filmOpened &&
    (filmPhase !== null ||
      (!filmKnown && event.eventType === "wedding"));
  // Slice A: private-link wedding without the film opens as the
  // same ceremony as the ONE link (seal tap, hero, countdown,
  // location), greeting the guest by name; the reply CTA waits
  // for the tap. Non-weddings keep the plain masthead + CTA.
  const [ceremonyOpened, setCeremonyOpened] = useState(false);
  // Ceremony feed: what the couple added reaches the default
  // ceremony even with the film off (private links included).
  const [ceremonyFeed, setCeremonyFeed] = useState<CeremonyFeed | null>(null);
  const ceremonyClosed =
    (event.eventType === "wedding" && filmKnown && !filmPhase && !ceremonyOpened) ||
    // Slice B: occasion guests open their own ceremony first.
    (isOccasionCeremony(event.eventType) && !ceremonyOpened);
  const openingClosed = envelopeClosed || ceremonyClosed;
  const filmBlocksReply = filmPhase === "save-the-date" || filmPhase === "thank-you";
  // Lifecycle (L3+L2): once replies have closed (the day after,
  // every persona) the invitation becomes thank-you / keepsake /
  // look-back — no reply CTA, no decline, no seat-confirm words.
  // Phase display only: nothing here promises the link itself
  // has closed (that screen is the server's own 410). Occasion
  // ceremonies and the film thank-you carry their own words.
  const lifecycle = guestLifecycleView({
    date: event.date,
    eventType: event.eventType,
    exempt: isDemo,
  });
  const repliesOpen = lifecycle.repliesOpen;
  const lifecycleNotice =
    !repliesOpen && filmPhase !== "thank-you" && !isOccasionCeremony(event.eventType)
      ? lifecycle.notice
      : null;
  const scrollToCta = () => {
    ctaRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
        .matches
        ? "auto"
        : "smooth",
      block: "center",
    });
  };

  // Premium round: paper hairline frame (curtain retired).
  // The burgundy is the locked booked-seat burgundy, reused as
  // fabric — the darker fold is the same burgundy mixed toward the
  // page ink, never a new colour.
  const curtainVars = {
    "--night-curtain-a": theme.gold,
    "--night-curtain-b": theme.gold,
  } as React.CSSProperties;

  // Slice E: the hall moment — derived from data, never the label.
  // No venue = no moment; a chosen seat = see it from your seat.
  const journey = deriveGuestJourney({
    eventType: event.eventType,
    venueId: event.venueId,
    tableCount: tables.length,
    mealCount: event.mealOptions?.length ?? 0,
    doorMode: event.doorMode,
    hasChosenSeat: focusTableLabel != null,
  });
  const hallMoment = (embedded: boolean) =>
    venue && journey.hallMoment ? (
      <HallInviteMoment
        venue={venue}
        theme={theme}
        tables={tables}
        mode={journey.hallMoment}
        focusTableLabel={focusTableLabel}
        mySeatIds={mySeatIds}
        embedded={embedded}
      />
    ) : null;

  return (
    <section className="night-curtain rise mt-4 text-center" style={curtainVars}>
      {/* Market journey: film on = the film is the invitation;
          the masthead must not repeat its names/date above it.
          The guest's own name still greets them under the film. */}
      {filmPhase && (
        <p data-sealed-addressee dir="auto" className="mt-2 break-words font-serif text-2xl font-semibold [overflow-wrap:anywhere]">
          {dict.ceremonyForGuest.replace("{name}", guest.name)}
        </p>
      )}
      {!openingClosed && !filmPhase && event.eventType !== "wedding" && !isOccasionCeremony(event.eventType) && (<>
      {/* Declutter (Shady 2026-12-13): the monogram seal/stamp is
          gone — the couple's/event's name IS the identity. */}
      <p className="eyebrow" style={{ color: eyebrowGold(theme) }}>
        {dict.cordiallyInvited}
      </p>
      <h1 className="font-script mt-6 break-words text-6xl leading-[1.35] [overflow-wrap:anywhere]" style={{ color: theme.ink }}>
        <SansDigits text={event.name} />
      </h1>
      <div className="divider-diamond mx-auto mt-6 max-w-xs">
        <span className="text-xs" style={{ color: theme.gold }}>
          ◆
        </span>
      </div>
      {/* v2.4 (item 7): the guest name is serif — "Guest 1" rendered
          as "Guest I". Digits ride in a sans span (see ui.tsx). */}
      <p data-addressee dir="auto" className="mt-8 break-words font-serif text-3xl font-semibold [overflow-wrap:anywhere]">
        {dict.ceremonyForGuest.replace("{name}", guest.name)}
      </p>
      {event.inviteText && (
        <p className="mx-auto mt-5 max-w-sm break-words text-[15px] leading-relaxed" style={{ color: theme.muted }}>
          {event.inviteText}
        </p>
      )}
      {/* B-INVITE: the date as a giant gold numeral beside the
          stacked month / weekday + time / venue. Each run is
          bidi-isolated (v2.5 B) — in Arabic the weekday, date and
          time used to garble; the numeral itself is locale-shaped
          (١٢ in Arabic, 12 in English). */}
      <div className="mt-8 flex items-center justify-center gap-4">
        {/* No font-serif here: the harness bans digits in serif
            (checkNoSerifDigits — v2.4 item 7, same rule as the guest
            name above). The numeral stays giant + gold + bold; only
            its typeface is the clean sans, so "12" reads as a numeral,
            not a serif figure. */}
        <span
          className="text-6xl font-bold leading-none"
          style={{ color: eyebrowGold(theme) }}
        >
          {dayNumeral}
        </span>
        <span className={`text-start text-[11px] font-semibold leading-relaxed opacity-80 ${lang === "ar" ? "" : "uppercase tracking-wide"}`}>
          <span className="block">
            <bdi>{monthYear}</bdi>
          </span>
          <span className="block">
            <bdi>{weekday}</bdi> — <span dir="ltr">{timeStr}</span>
          </span>
          {/* Phase 3 (M3): no venue line for a no-hall event. */}
          {venue && (
            <span className="block">
              <bdi>{venueLine(venue, lang)}</bdi>
            </span>
          )}
        </span>
      </div>
      {/* E11: the guest's own separated hall — name, its reception
          time, its entrance and its note. The payload carries only
          this hall; [] means the host has not assigned one yet. */}
      {event.hallSections && (
        <div className="mx-auto mt-6 max-w-sm rounded-2xl border p-4" style={{ borderColor: `${theme.gold}66` }}>
          {event.hallSections[0] ? (
            <>
              <p className="font-semibold">
                {dict.sepHallsYourHall}: <bdi>{lang === "ar" ? event.hallSections[0].labelAr : event.hallSections[0].labelEn}</bdi>
              </p>
              {event.hallSections[0].startsAt && (
                <p className="mt-1 text-sm opacity-80">
                  {dict.sepHallsTime}: <span dir="ltr">{formatEventTime(new Date(event.hallSections[0].startsAt), lang)}</span>
                </p>
              )}
              {(lang === "ar" ? event.hallSections[0].gateAr : event.hallSections[0].gateEn) && (
                <p className="mt-1 text-sm opacity-80">
                  {dict.sepHallsGate}: <bdi>{lang === "ar" ? event.hallSections[0].gateAr : event.hallSections[0].gateEn}</bdi>
                </p>
              )}
              {(lang === "ar" ? event.hallSections[0].noteAr : event.hallSections[0].noteEn) && (
                <p className="mt-1 text-sm opacity-80">
                  <bdi>{lang === "ar" ? event.hallSections[0].noteAr : event.hallSections[0].noteEn}</bdi>
                </p>
              )}
            </>
          ) : (
            <p className="text-sm font-semibold">{dict.sepHallsUnassigned}</p>
          )}
        </div>
      )}
      {/* O5 (D3 / I-2) + amendment (decision (b), 2026-12-08):
          the discreet host line — one small letterspaced line under
          the date/venue, in the accent (gold, or the organizer's
          brand colour where one applies), with the resolved mark
          SMALL beside it (OrganizerMark, h-5 w-5 — a quarter of the
          h-20 seal, never at seal scale). The seal, the script name
          and the guest name above are untouched, and the eye still
          lands on them first. The name resolves per language (the
          O4 fallback: the other script as typed, never
          auto-transliterated) — the guest is never told about the
          fallback, they simply see the name. Null organizer (or a
          name that somehow resolves to nothing) renders nothing. */}
      {organizer &&
        (() => {
          const name = resolveDisplayName(organizer, lang);
          if (!name.value) return null;
          return (
            <p className={`mt-4 flex items-center justify-center gap-2 text-sm ${lang === "ar" ? "" : "tracking-wide"}`} style={{ color: eyebrowGold(theme) }}>
              <OrganizerMark organizer={organizer} lang={lang} tone="accent" accent={theme.gold} />
              <span>
                {dict.profileHostedBy}{" "}
                <bdi className="font-bold">{name.value}</bdi>
              </span>
            </p>
          );
        })()}
      {/* v1.5 (P0-2): the reserved-seat box below uses the venue's
          surface, not fixed white — on the Summit Hall's dark
          background, ivory text on a white card read at ~1.4:1. */}
      {repliesOpen && guest.mode === "assigned" && seatsSummary ? (
        <div
          className="mt-6 rounded-2xl border p-4 shadow-sm"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <p className="font-semibold">{dict.yourReservedSeat}</p>
          <p className="mt-1 text-sm opacity-80">
            {seatsSummary} — {dict.confirmMealOnly}
          </p>
        </div>
      ) : null}
      </>)}
      {/* Wave 4 W4-04: the wedding film (seal, music, photos, the
          night, gifts) — renders only when the host enabled it;
          private links get the same film as the ONE link. */}
      {envelopeClosed && !filmKnown && <EnvelopeSkeleton theme={theme} />}
      {isOccasionCeremony(event.eventType) && (
        <OccasionCeremony
          event={event}
          venue={venue}
          guestName={guest.name}
          rich={ceremonyFeed ? occasionRichFromFeed(localizeCeremonyFeed(ceremonyFeed, lang)) : undefined}
          onOpened={() => setCeremonyOpened(true)}
        />
      )}
      {/* Slice B: an assigned occasion guest still sees their
          reserved seat after opening — the ceremony replaces the
          masthead, never the seat truth. */}
      {isOccasionCeremony(event.eventType) && !openingClosed && repliesOpen &&
        guest.mode === "assigned" && seatsSummary ? (
        <div
          className="mx-auto mt-6 max-w-md rounded-2xl border p-4 shadow-sm"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <p className="font-semibold">{dict.yourReservedSeat}</p>
          <p className="mt-1 text-sm opacity-80">
            {seatsSummary} — {dict.confirmMealOnly}
          </p>
        </div>
      ) : null}
      {event.eventType === "wedding" && filmKnown && !filmPhase && (
        <WeddingCeremony
          event={event}
          venue={venue}
          theme={theme}
          guestName={guest.name}
          rich={ceremonyFeed ? localizeCeremonyFeed(ceremonyFeed, lang) : undefined}
          onOpened={() => setCeremonyOpened(true)}
          hallMoment={hallMoment(true)}
        />
      )}
      <WeddingFilmSection
        eventId={event.id}
        eventName={event.name}
        eventDate={event.date}
        venueLine={venue ? venueLine(venue, lang) : ""}
        theme={theme}
        onPhase={setFilmPhase}
        onCeremony={(feed) => {
          setCeremonyFeed(feed);
          onCeremonyFeed?.(feed);
        }}
        onKnown={() => setFilmKnown(true)}
        onOpened={() => setFilmOpened(true)}
        hasVenue={venue != null}
        venuePhoto={venue?.photo ?? null}
        hallMoment={hallMoment(true)}
      />
      {!openingClosed && (<>
      {/* B-INVITE: the venue photo is the backdrop the curtain opens
          onto — the REAL hall photo, in the same 16/10 frame + scrim
          + caption pattern as the map screen. Photo stays OPTIONAL:
          no photo → the dark ground stands alone, as today. Phase 3
          (M3): a no-hall event has no photo at all. */}
      {/* Ceremony already shows the place photo in its location section. */}
      {venue && event.eventType !== "wedding" && hallMoment(false)}
      {venue?.photo && event.eventType !== "wedding" && !journey.hallMoment && !isOccasionCeremony(event.eventType) && (
        <div className="relative mx-auto mt-6 aspect-[16/10] max-w-sm overflow-hidden rounded-2xl">
          <Image
            src={venue.photo}
            alt={venueName(venue, lang)}
            width={800}
            height={500}
            loading="lazy"
            unoptimized={venue.photo.startsWith("data:")}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="photo-scrim absolute inset-0" aria-hidden />
          <p className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
            {dict.thePlace}
          </p>
        </div>
      )}
      {/* Identity34: sticky reply — never buried, and the action
          is the platform lime on every occasion (gold is the
          wedding seal accent only). Repaint lives in globals .night-cta-gold. */}
      {lifecycleNotice && (
        <LifecycleNotice notice={lifecycleNotice} accent={theme.gold} surface={theme.surface} />
      )}
      {!filmBlocksReply && repliesOpen && (
      <button
        type="button"
        ref={ctaRef}
        onClick={onChooseSeat}
        className={`night-cta-gold sticky z-10 mt-8 min-h-14 w-full rounded-full px-6 py-4 text-base font-bold shadow-lg ${lang === "ar" ? "" : "tracking-wide"}`}
        style={{ bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        {/* Phase 3 (M3): a seatless guest confirms attendance — there
            is no seat to choose. */}
        {hallViewOnly
          ? dict.seeTheHall
          : !hasSeating
            ? dict.confirmAttendance
          : guest.mode === "assigned"
            ? dict.confirmYourSeat
            : dict.chooseYourSeat}
      </button>
      )}
      {/* B-INVITE: a small bouncing chevron inviting scroll to the
          next frame. It scrolls the page to the CTA — it never opens
          the map itself, so it reads as "scroll", not "tap here".
          Hidden under reduced motion (see globals.css (former night-unfolds section)). */}
      {repliesOpen && !filmBlocksReply && (
      <button
        type="button"
        onClick={scrollToCta}
        aria-label={dict.nightScrollHint}
        className="night-chevron mx-auto mt-2 flex h-11 w-11 items-center justify-center text-xl"
        style={{ color: theme.gold }}
      >
        <span aria-hidden>⌄</span>
      </button>
      )}
      {/* Wave 6 (K3): the decline failure notice — rendered where the
          confirm dialog was, so the guest sees why they are still
          invited instead of a dialog that just closed. */}
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      {/* v2.5 (B): "Can't make it" asks first — the first tap arms the
          confirm ("Are you sure?"), the second declines. The armed
          button says so and offers a way back. */}
      {filmBlocksReply || !repliesOpen ? null : declineArmed ? (
        <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: `${theme.gold}66`, background: theme.surface }}>
          <p className="text-sm font-semibold">{dict.declineConfirmTitle}</p>
          <p className="mt-1 text-xs opacity-70">{dict.declineConfirmBody}</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onDecline}
              disabled={busy}
              className="pill-action min-h-11 flex-1 rounded-full border px-4 py-2.5 text-sm font-bold"
              style={{ borderColor: theme.burgundy, color: theme.burgundy }}
            >
              {dict.declineConfirmYes}
            </button>
            <button
              type="button"
              onClick={onCancelDecline}
              className="btn-gold min-h-11 flex-1 rounded-full px-4 py-2.5 text-sm font-bold"
            >
              {dict.declineConfirmNo}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onDecline}
          disabled={busy}
          className="mt-2 inline-flex min-h-11 items-center px-3 text-sm underline opacity-70"
        >
          {dict.cantMakeIt}
        </button>
      )}
      {/* Step 5 (D4): the demo invitation's discreet funnel footer —
          a visitor looking at the finished dinner can start from
          its setup. Below the guest's own actions, small and
          unobtrusive, so the invitation stays the guest's screen.
          Real invitations render nothing here. */}
      {isDemo && demoDuplicateHref && (
        <p className="mx-auto mt-8 max-w-sm text-sm leading-relaxed opacity-70">
          {dict.demoUseSetupWhat}{" "}
          <Link href={demoDuplicateHref} className="inline-flex min-h-11 items-center font-semibold underline">
            {dict.demoUseSetup}
          </Link>
        </p>
      )}
      </>)}
    </section>
  );
}
