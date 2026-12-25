"use client";

/**
 * The invitation masthead for the ONE general link (market
 * journey, Shady 2026-12-14: the wedding invitation couples send
 * to everyone must look like an invitation before it looks like
 * a form). When the couple enabled the wedding film, the film IS
 * the invitation and this never renders; when they did not —
 * the default — the guest still opens a ceremony: arch hairline,
 * the couple's names in script, their own invitation words, the
 * date as a masthead numeral, a quiet countdown, and the place.
 * Nothing here needs host data beyond what the event already
 * carries; absent pieces (no invite text, no venue, no photo)
 * leave clean absence, never a ghost shell.
 */
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { formatEventTime, venueLine, venueName } from "@/lib/i18n-client";
import { isConfirmationOccasion } from "@/lib/shared/persona-defaults";
import { eyebrowGold, type Event, type Venue, type VenueTheme } from "@/lib/types";
import { FilmCountdown } from "@/components/wedding-film/WeddingFilmSection";

export default function InvitationMasthead({
  event,
  venue,
  theme,
  guestName,
}: {
  event: Event;
  venue: Venue | null;
  theme: VenueTheme;
  /** Only once the general-link guest has typed their own name —
   *  anonymous visitors see no name, never a fake one. */
  guestName?: string;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const dayNumeral = date.toLocaleDateString(locale, { day: "numeric" });
  const monthYear = date.toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
  const weekday = date.toLocaleDateString(locale, { weekday: "long" });
  const timeStr = formatEventTime(date, lang);
  const gold = eyebrowGold(theme);
  // Slice B: a company dinner or conference that chose one
  // general link still opens in its own world — plain world
  // name, modern voice — never the wedding arch's script and
  // "warmly invited" borrowed onto a work night. Vocabulary
  // branches on the label; capability stays on the data.
  const professional =
    event.eventType === "conference"
      ? dict.eventTypeConference
      : event.eventType === "annual-dinner"
        ? dict.eventTypeAnnualDinner
        : null;

  return (
    <div
      data-invitation-masthead
      data-masthead-world={professional ? event.eventType : "occasion"}
      className="mx-auto mt-2 max-w-md border px-5 pb-9 pt-10"
      style={{
        borderColor: `${theme.gold}59`,
        background: theme.surface,
        color: theme.ink,
        borderRadius: professional ? "18px" : "999px 999px 18px 18px",
        boxShadow: "0 18px 44px -28px rgba(59,42,30,.45)",
      }}
    >
      <p className="eyebrow" style={{ color: gold }}>
        {professional ?? dict.cordiallyInvited}
      </p>
      <h1 dir="auto"
        className={`${professional ? "world-name-modern" : "font-script text-6xl leading-tight"} mt-5 break-words [overflow-wrap:anywhere]`}
        style={{ color: theme.ink }}
      >
        <SansDigits text={event.name} />
      </h1>
      <div className="divider-diamond mx-auto mt-6 max-w-[180px]" aria-hidden>
        <span className="text-xs" style={{ color: theme.gold }}>◆</span>
      </div>
      {guestName && (
        <p data-addressee dir="auto" className="mt-6 break-words font-serif text-2xl font-semibold [overflow-wrap:anywhere]">
          {dict.ceremonyForGuest.replace("{name}", guestName)}
        </p>
      )}
      {event.inviteText && (
        <p dir="auto"
          className="mx-auto mt-5 max-w-sm break-words font-serif text-[17px] italic leading-relaxed"
          style={{ color: theme.muted }}
        >
          {event.inviteText}
        </p>
      )}
      {/* Date as masthead numeral; every run bidi-isolated so the
          Arabic order reads weekday, day, month — never garbled. */}
      <div className="mt-8 flex items-center justify-center gap-4">
        <span className="text-6xl font-bold leading-none" style={{ color: gold }}>
          {dayNumeral}
        </span>
        <span className={`text-start text-[11px] font-semibold leading-relaxed opacity-80 ${lang === "ar" ? "" : "uppercase tracking-wide"}`}>
          <span className="block"><bdi>{monthYear}</bdi></span>
          <span className="block">
            <bdi>{weekday}</bdi> — <span dir="ltr">{timeStr}</span>
          </span>
          {venue && (
            <span className="block"><bdi>{venueLine(venue, lang)}</bdi></span>
          )}
        </span>
      </div>
      {isConfirmationOccasion(event.eventType) && (
        <FilmCountdown eventDate={event.date} theme={theme} />
      )}
      {/* One verb on this screen: the eye lands on the names,
          follows the arch down to the date, and is handed to
          the reply — no competing choices in between. */}
      <a
        href="#rsvp"
        className={`pill-action mt-9 inline-flex min-h-11 items-center rounded-full border px-6 py-3 text-sm font-bold ${lang === "ar" ? "" : "tracking-wide"}`}
        style={{ borderColor: `${theme.gold}99`, color: gold }}
      >
        {dict.invitationReplyVerb}
      </a>
      {venue?.photo && (
        <figure className="relative mx-auto mt-9 aspect-[16/10] overflow-hidden rounded-xl">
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
          <figcaption className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
            {dict.thePlace} · <bdi>{venueName(venue, lang)}</bdi>
          </figcaption>
        </figure>
      )}
    </div>
  );
}
