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
import { sealInitials } from "@/components/wedding-film/film-sections";
import styles from "./wedding-ceremony.module.css";

export default function InvitationMasthead({
  event,
  venue,
  theme,
  guestName,
  replyHref = "#rsvp",
  namesHeadingLevel = 1,
}: {
  event: Event;
  venue: Venue | null;
  theme: VenueTheme;
  /** Reply anchor; null when the caller's sticky reply bar is the
   *  one next step (private link) — never a dead anchor. */
  replyHref?: string | null;
  /** Only once the general-link guest has typed their own name —
   *  anonymous visitors see no name, never a fake one. */
  guestName?: string;
  namesHeadingLevel?: 1 | 2;
}) {
  const NamesHeading = namesHeadingLevel === 2 ? "h2" : "h1";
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
        : event.eventType === "standing-reception"
          ? dict.eventTypeStandingReception
          : null;

  return (
    <div
      data-invitation-masthead
      data-masthead-world={professional ? event.eventType : "occasion"}
      className="mx-auto mt-2 max-w-md border px-5 pb-8 pt-8"
      style={{
        borderColor: `${theme.gold}59`,
        background: theme.surface,
        color: theme.ink,
        borderRadius: professional ? "18px" : "999px 999px 18px 18px",
        boxShadow: "0 18px 44px -28px rgba(59,42,30,.45)",
      }}
    >
      {!professional && (
        <span aria-hidden data-part="hero-seal" className={`${styles.heroSeal} relative`}
          style={{ "--ceremony-gold": theme.gold } as React.CSSProperties}>
          <span className={`${styles.sealInitials} font-serif text-lg font-bold`}>
            {sealInitials(event.name)}
          </span>
        </span>
      )}
      <p className={`eyebrow ${professional ? "" : "mt-6"}`} style={{ color: gold }}>
        {professional ?? dict.cordiallyInvited}
      </p>
      <NamesHeading dir="auto"
        className={`${professional ? "world-name-modern" : `${styles.names} font-script`} mt-5 break-words [overflow-wrap:anywhere]`}
        style={{ color: theme.ink }}
      >
        <SansDigits text={event.name} />
      </NamesHeading>
      <div className="divider-diamond mx-auto mt-6 max-w-[180px]" aria-hidden>
        <span className="text-xs" style={{ color: theme.gold }}>◆</span>
      </div>
      {guestName && (
        <p data-addressee dir="auto" className="mt-5 break-words text-xl font-bold [overflow-wrap:anywhere]">
          {dict.ceremonyForGuest.replace("{name}", guestName)}
        </p>
      )}
      {event.inviteText && (
        <p dir="auto"
          className="mx-auto mt-5 max-w-sm break-words text-[15px] leading-relaxed"
          style={{ color: theme.muted }}
        >
          {event.inviteText}
        </p>
      )}
      {/* Date as masthead numeral; every run bidi-isolated so the
          Arabic order reads weekday, day, month — never garbled. */}
      <div className="mt-7">
        <p className={styles.dateBold}>
          <bdi>{weekday}</bdi>
          {" · "}
          <bdi>{dayNumeral} {monthYear}</bdi>
          {" · "}
          <span dir="ltr">{timeStr}</span>
        </p>
        {venue && (
          <p className={`${styles.venueLine} mt-1`} style={{ color: theme.muted }}>
            <bdi>{venueLine(venue, lang)}</bdi>
          </p>
        )}
      </div>
      {isConfirmationOccasion(event.eventType) && (
        <div className={styles.countdownTiles}
          style={{ "--ceremony-gold": theme.gold } as React.CSSProperties}>
          <FilmCountdown eventDate={event.date} theme={theme} />
        </div>
      )}
      {/* One verb on this screen: the eye lands on the names,
          follows the arch down to the date, and is handed to
          the reply — no competing choices in between. */}
      {replyHref && (
      <a
        href={replyHref}
        className={`btn-secondary ${styles.replyVerb} mt-7 inline-flex items-center justify-center rounded-full`}
        style={{ "--ceremony-gold": theme.gold } as React.CSSProperties}
      >
        {dict.invitationReplyVerb}
      </a>
      )}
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
