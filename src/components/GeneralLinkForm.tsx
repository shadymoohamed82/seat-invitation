"use client";

/**
 * General link — the host chose "one general link that spreads".
 * The guest enters their name and replies; replies are confirmed
 * straight away unless the host opted into confirming each one
 * first (pick_mode 'approval'), in which case they wait in the
 * host's approval queue.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { useTheme } from "next-themes";
import { ThemeToggle, ErrorNotice, Skeleton, SansDigits } from "@/components/ui";
import { effectiveTheme, toDarkTheme } from "@/lib/types";
import { DEMO_EVENT_ID_UI, formatEventDate, formatPartyEcho, translateKnownMessage, venueName } from "@/lib/i18n-client";
import type { Event, Venue } from "@/lib/types";
import WeddingFilmSection, { EnvelopeSkeleton } from "@/components/wedding-film/WeddingFilmSection";
import InvitationMasthead from "@/components/invite/InvitationMasthead";
import WeddingCeremony from "@/components/invite/WeddingCeremony";
import OccasionCeremony from "@/components/invite/OccasionCeremony";
import { isOccasionCeremony, occasionCeremonyConfig } from "@/components/invite/occasion-ceremony-logic";
import { worldComposition } from "@/lib/shared/world-composition";
import ceremonyStyles from "@/components/invite/occasion-ceremony.module.css";
import dynamic from "next/dynamic";
// Lazy (finish3, InviteScreen parity): the hall moment carries
// the seat map — a confirmation-only general-link guest must not
// download the twin on first paint. Rendered only with a venue.
const HallInviteMoment = dynamic(
  () => import("@/components/invite/HallInviteMoment"),
  { ssr: false, loading: () => null },
);
import type { WeddingPhase } from "@/lib/shared/wedding-film";
import { localizeCeremonyFeed, occasionRichFromFeed, type CeremonyFeed } from "@/lib/shared/ceremony-feed";
import Link from "next/link";
import { recoverHref } from "@/lib/shared/share-link";
import { guestLifecycleView } from "@/lib/shared/guest-lifecycle";
import LifecycleNotice from "@/components/invite/LifecycleNotice";
import identity from "@/components/identity33/identity.module.css";

export default function GeneralLinkForm({ eventId }: { eventId: string }) {
  const { lang, dict } = useLang();
  const { resolvedTheme } = useTheme();
  const router = useRouter();
  const [event, setEvent] = useState<Event | null>(null);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [name, setName] = useState("");
  // Wave 4 W4-04 family RSVP + same-link phase.
  const [partySize, setPartySize] = useState(1);
  // No preselected answer: attending / not is the guest's own
  // choice, never a default that biases the reply (Lane B).
  const [attending, setAttending] = useState<boolean | null>(null);
  // E11: separated halls — the guest's hall, preselected when the
  // host sent this hall's own link (?section=men|women).
  const [sectionId, setSectionId] = useState<"men" | "women" | null>(() => {
    if (typeof window === "undefined") return null;
    const s = new URLSearchParams(window.location.search).get("section");
    return s === "men" || s === "women" ? s : null;
  });
  const [filmPhase, setFilmPhase] = useState<WeddingPhase | null>(null);
  // Close-round (a): no masthead/RSVP flash. A wedding link holds
  // its masthead until the film fetch settles (filmKnown) — the
  // envelope is the whole invitation from first paint, never a
  // cover dropped over a painted RSVP. Non-weddings never wait;
  // a settled null phase (disabled/none/failed) never gates.
  const [filmKnown, setFilmKnown] = useState(false);
  const [filmOpened, setFilmOpened] = useState(false);
  const envelopeClosed =
    !filmOpened &&
    (filmPhase !== null ||
      (!filmKnown && event?.eventType === "wedding"));
  // Slice A: a wedding without the film still opens as a ceremony —
  // sealed arch card first, reply only after the tap (return visits
  // skip the opening inside WeddingCeremony). Other occasions keep
  // the masthead; company/conference never get an envelope forced.
  const [ceremonyOpened, setCeremonyOpened] = useState(false);
  // Ceremony feed: photos/programme/music/dress the couple added
  // reach the default ceremony even with the film off.
  const [ceremonyFeed, setCeremonyFeed] = useState<CeremonyFeed | null>(null);
  const ceremonyClosed =
    (event?.eventType === "wedding" && filmKnown && !filmPhase && !ceremonyOpened) ||
    // Slice B: each occasion opens its own closed object first;
    // the reply waits for the tap, return visits skip inside.
    (isOccasionCeremony(event?.eventType) && !ceremonyOpened);
  const openingClosed = envelopeClosed || ceremonyClosed;
  const [declinedDone, setDeclinedDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{
    title: string;
    reason?: string;
    action?: string;
  } | null>(null);
  // v2.4 (item 5): the host deleted this event — the public GET and
  // the register POST both answer 410 with the event name, and this
  // page says so plainly instead of "this link doesn't work".
  const [deleted, setDeleted] = useState<{ eventName: string } | null>(null);
  // Lifecycle (L3+L2): the server itself refused the view with
  // 410 LINK_CLOSED (enforce mode, non-grandfathered) — only then
  // may the closed words render. While the flag is off this state
  // is unreachable and no copy promises closure. A 409
  // REPLIES_CLOSED on register (the day turned while the page was
  // open) folds into the post-event notice instead.
  const [linkClosed, setLinkClosed] = useState(false);
  const [serverRepliesClosed, setServerRepliesClosed] = useState(false);
  // Name-system: calm already-replied guard — same folded name
  // already replied; a distinct same-name person confirms once.
  const [alreadyReplied, setAlreadyReplied] = useState(false);
  // Detail30: name error lives at the field, not only in a notice.
  const [nameError, setNameError] = useState(false);

  useEffect(() => {
    fetch(`/api/events/${eventId}/public`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) {
          if (r.status === 410) {
            const body = await r.json().catch(() => null);
            if (body?.code === "LINK_CLOSED") {
              setLinkClosed(true);
              return null;
            }
            setDeleted({
              eventName:
                typeof body?.eventName === "string" ? body.eventName : "",
            });
            return null;
          }
          throw new Error(dict.error);
        }
        return r.json();
      })
      .then((d) => {
        if (!d) return;
        // Malformed 200: a failed load with retry words, never a
        // skeleton forever (event undefined) or a crash.
        if (!d.event || typeof d.event !== "object" ||
            typeof d.event.id !== "string") {
          throw new Error(dict.error);
        }
        setEvent(d.event);
        setVenue(d.venue ?? null);
      })
      .catch(() =>
        // v2.23 (F8): a load failure is not an invalid link — the
        // page could not be reached at all. Say that, with WHAT NEXT.
        setError({
          title: dict.loadFailedTitle,
          reason: dict.loadFailedWhy,
          action: dict.loadFailedNext,
        }),
      );
  }, [eventId, dict.error]);

  // v2.12 (Wave 3, Worker C): the open-count beacon (v2.7) — fire
  // once per page load so the host sees the spreading link spread.
  // Fire-and-forget: a failure here never blocks the page, and the
  // route dedups repeat opens from this browser with a marker
  // cookie, so a reload does not inflate the count.
  useEffect(() => {
    fetch(`/api/invite/general/${eventId}/open`, { method: "POST" }).catch(() => {});
  }, [eventId]);

  async function register(confirmDistinct = false) {
    if (!name.trim()) {
      setNameError(true);
      document.getElementById("rsvp-name")?.focus();
      return;
    }
    setNameError(false);
    if (attending === null) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/invite/general/${eventId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), partySize, attending, ...(sectionId ? { sectionId } : {}), ...(confirmDistinct ? { confirmDistinct: true } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // v2.4 (item 5): 410 means the host deleted the event — show
        // the deleted screen, not the generic error notice.
        if (res.status === 410) {
          if (data.code === "LINK_CLOSED") {
            setLinkClosed(true);
            return;
          }
          setDeleted({
            eventName:
              typeof data.eventName === "string" ? data.eventName : "",
          });
          return;
        }
        if (data.code === "ALREADY_REPLIED") {
          setAlreadyReplied(true);
          return;
        }
        if (data.code === "REPLIES_CLOSED") {
          setServerRepliesClosed(true);
          return;
        }
        // Show the server's own reason, translated — never its raw
        // English text ("This event is full", "General link is closed").
        setError({
          title: dict.errorTitle,
          reason:
            typeof data.error === "string"
              ? translateKnownMessage(data.error, dict)
              : dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      if (!data.guest || typeof data.guest !== "object" ||
          (attending && typeof data.token !== "string")) {
        // Malformed 200: name/phone stay typed, no /invite/undefined.
        setError({
          title: dict.errorTitle,
          reason: dict.errorWhy,
          action: dict.errorNext,
        });
        return;
      }
      if (!attending) { setDeclinedDone(true); return; }
      router.push(`/invite/${data.token}`);
    } catch {
      setError({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      });
    } finally {
      setBusy(false);
    }
  }

  if (deleted) {
    // v2.4 (item 5): the host deleted this event — plain language,
    // with the event name when known.
    return (
      <main className={`mx-auto max-w-xl px-4 pb-16 pt-6 text-center ${identity.scope}`}>
        <div className="flex justify-end"><div className="flex items-center gap-2"><ThemeToggle /><LanguageToggle /></div></div>
        <p className="mt-10 text-3xl font-extrabold tracking-tight">
          {dict.eventDeletedTitle}
        </p>
        {deleted.eventName && (
          <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed opacity-80">
            {dict.eventDeletedWhy.replace("{name}", deleted.eventName)}
          </p>
        )}
        <p className="mt-8"><Link href="/" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4">{dict.brand}</Link></p>
      </main>
    );
  }
  if (linkClosed) {
    // The server closed this view itself — calm closed words, in
    // the guest's language, with a way to switch it.
    return (
      <main className={`mx-auto max-w-xl px-4 pb-16 pt-6 text-center ${identity.scope}`}>
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
        <p className="mt-10 text-3xl font-extrabold tracking-tight">
          {dict.lifecycleClosedTitle}
        </p>
        <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed opacity-80">
          {dict.lifecycleClosedBody}
        </p>
      </main>
    );
  }
  if (error && !event) {
    return (
      <main className={`mx-auto max-w-xl px-4 pb-16 pt-6 text-center ${identity.scope}`}>
        <div className="flex justify-end"><div className="flex items-center gap-2"><ThemeToggle /><LanguageToggle /></div></div>
        <div className="mt-10 text-start"><ErrorNotice
          title={error.title}
          reason={error.reason}
          action={error.action}
          onDismiss={() => setError(null)}
        /></div>
      </main>
    );
  }
  if (!event) {
    // Skeleton, shaped like the name form — no blank page.
    return (
      <main className={`mx-auto max-w-xl px-4 pt-16 ${identity.scope}`} aria-busy="true">
        <div className="flex flex-col items-center">
          <Skeleton className="h-14 w-72 rounded-2xl" />
          <Skeleton className="mt-4 h-4 w-56 rounded-2xl" />
          <Skeleton className="mt-8 h-12 w-full max-w-sm rounded-2xl" />
          <Skeleton className="mt-4 h-12 w-full max-w-sm rounded-full" />
        </div>
      </main>
    );
  }

  // Dark mode re-derives the venue palette (see lib/types.ts). The
  // venue-only fallback matters too: the closed-link screen has no
  // event, and it must not flash light in dark mode.
  const dark = resolvedTheme === "dark";
  // A no-hall wedding still gets its film: theme falls back to the
  // event override / built-in palette, never undefined (the film
  // mount below is theme-gated and used to vanish without a venue).
  const theme = event
    ? effectiveTheme(event, venue, dark)
    : venue
      ? toDarkTheme(venue.theme)
      : undefined;
  // Slice E: the hall moment on the ONE link — the venue's own shape
  // (the public payload carries no seats, and none are needed to
  // look). No venue = no moment. Mode is "view": nobody has a seat
  // yet on a general link.
  const hallMomentNode = (embedded: boolean) =>
    venue && theme ? (
      <HallInviteMoment venue={venue} theme={theme} tables={[]} mode="view" embedded={embedded} />
    ) : null;
  const date = new Date(event.date);
  const dateStr = formatEventDate(date, lang);
  // Lifecycle (L3+L2): post-event phase display + reply gating.
  // Occasion ceremonies carry their own notice; the wedding
  // film's thank-you phase is its own words — neither duplicates.
  const lifecycle = guestLifecycleView({
    date: event.date,
    eventType: event.eventType,
    exempt: eventId === DEMO_EVENT_ID_UI,
  });
  const repliesOpen = lifecycle.repliesOpen && !serverRepliesClosed;
  // Slice C reply in-world (presentation only — attending stays a
  // boolean, no preselected answer, approval logic untouched):
  // launch worlds ask in their own register and fill the one
  // action with their own accent; gold is the wedding's alone.
  // Non-launch occasions keep today's words and gold exactly.
  const replyComp = worldComposition(event.eventType);
  const replyCfg = isOccasionCeremony(event.eventType)
    ? occasionCeremonyConfig(event.eventType)
    : null;
  const replyAccent = replyComp && replyCfg ? replyCfg.accentText : null;
  
  const acceptLabel = replyComp ? dict[replyComp.reply.acceptKey] : dict.filmComing;
  const declineLabel = replyComp ? dict[replyComp.reply.declineKey] : dict.filmCantCome;
  const replyMarker = replyComp
    ? { diamond: ceremonyStyles.markerDiamond, knot: ceremonyStyles.markerKnot,
        candle: ceremonyStyles.markerCandle, rosette: ceremonyStyles.markerRosette }[replyComp.chapterMarker]
    : "";
  const lifecycleNotice =
    !repliesOpen && filmPhase !== "thank-you" && !isOccasionCeremony(event.eventType)
      ? (lifecycle.notice ?? "look-back")
      : null;

  // The host may have switched this event to private invitations or
  // closed the general link. Say so up front — never show a name form
  // that is doomed to fail on submit. (v1.1)
  const generalOpen = event.linkMode === "general" && event.generalOpen;
  if (!generalOpen) {
    return (
      <main
        className={`min-h-screen ${identity.scope}`}
        style={{ background: theme?.bg ?? "var(--chrome-bg)", color: theme?.ink ?? "var(--chrome-ink)" }}
      >
        <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
          {/* v1.5 (P1-3): this branch rendered TWO theme toggles — a
              stray nested copy. One ThemeToggle + one LanguageToggle,
              exactly like the open branch below. */}
          <div className="flex justify-end">
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <LanguageToggle />
            </div>
          </div>
          <section className="rise mt-6 text-center">
            <h1 className="font-script mt-6 break-words text-6xl leading-[1.35] [overflow-wrap:anywhere]"><SansDigits text={event.name} /></h1>
            <p className="mt-2 text-sm opacity-80">
              <bdi>{dateStr}</bdi>{venue ? <> · <bdi>{venueName(venue, lang)}</bdi></> : null}
            </p>
            <div className="mx-auto mt-8 max-w-sm text-start">
              <ErrorNotice
                title={dict.generalLinkClosedTitle}
                reason={dict.generalLinkClosedWhy}
                action={dict.generalLinkClosedNext}
              />
              {/* R2-6: lost-link recovery with this event's phone
                  context — the guest still has their phone. */}
              <p className="mt-4 text-center text-sm">
                <Link href={recoverHref(eventId)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  {dict.landingLostLink}
                </Link>
              </p>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main
      className={`min-h-screen ${identity.scope}`}
      style={{ background: theme?.bg ?? "var(--chrome-bg)", color: theme?.ink ?? "var(--chrome-ink)" }}
    >
      <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
        <section className="rise mt-6 text-center">
          {/* Market journey: no film = the invitation masthead is
              the ceremony (names, their words, date, countdown,
              place). Film on = the film is the invitation and the
              masthead never duplicates its names/date above it. */}
          {!openingClosed && !filmPhase && theme && event.eventType !== "wedding" && !isOccasionCeremony(event.eventType) && (
            <InvitationMasthead event={event} venue={venue} theme={theme} guestName={name.trim() || undefined} />
          )}
          {isOccasionCeremony(event.eventType) && theme && (
            <OccasionCeremony
              event={event}
              venue={venue}
              guestName={name.trim() || undefined}
              rich={ceremonyFeed ? occasionRichFromFeed(localizeCeremonyFeed(ceremonyFeed, lang)) : undefined}
              replyHref={repliesOpen ? "#rsvp" : undefined}
              onOpened={() => setCeremonyOpened(true)}
            />
          )}
          {!openingClosed && !filmPhase && event.eventType !== "wedding" && hallMomentNode(false)}
          {event.eventType === "wedding" && filmKnown && !filmPhase && theme && (
            <WeddingCeremony
              event={event}
              venue={venue}
              theme={theme}
              guestName={name.trim() || undefined}
              rich={ceremonyFeed ? localizeCeremonyFeed(ceremonyFeed, lang) : undefined}
              replyHref={repliesOpen ? "#rsvp" : undefined}
              onOpened={() => setCeremonyOpened(true)}
              hallMoment={hallMomentNode(true)}
            />
          )}
          {envelopeClosed && !filmKnown && theme && (
            <EnvelopeSkeleton theme={theme} />
          )}
          {theme && (
            <WeddingFilmSection
              eventId={eventId}
              eventName={event.name}
              eventDate={event.date}
              venueLine={venue ? venueName(venue, lang) : ""}
              theme={theme}
              onPhase={setFilmPhase}
              onCeremony={setCeremonyFeed}
              onKnown={() => setFilmKnown(true)}
              onOpened={() => setFilmOpened(true)}
              hasVenue={venue != null}
              venuePhoto={venue?.photo ?? null}
              hallMoment={hallMomentNode(true)}
            />
          )}
          {openingClosed ? null : declinedDone ? (
            <div className="mx-auto mt-8 max-w-sm" data-reply-success>
              <svg aria-hidden viewBox="0 0 52 52" className={`${ceremonyStyles.checkDraw} mx-auto mb-4 h-14 w-14`}
                fill="none" stroke={replyAccent ?? theme?.gold ?? "var(--brand-gold-deep)"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="26" cy="26" r="24" />
                <path d="M15 27l7.5 7.5L37 19" />
              </svg>
              {name.trim() && (
                <p data-addressee dir="auto" className="break-words font-serif text-xl font-semibold [overflow-wrap:anywhere]">
                  {dict.ceremonyForGuest.replace("{name}", name.trim())}
                </p>
              )}
              <p className="mt-2 text-2xl font-extrabold tracking-tight">{dict.filmDeclinedThanks}</p>
            </div>
          ) : filmPhase === "save-the-date" || filmPhase === "thank-you" ? null : !repliesOpen ? (
            lifecycleNotice ? (
              <LifecycleNotice notice={lifecycleNotice} accent={theme?.gold} surface={theme?.surface} />
            ) : null
          ) : (
          <div id="rsvp" data-chapter="reply" data-chapter-frame={replyComp?.chapterFrame ?? "plain"} className="mx-auto mt-10 max-w-sm scroll-mt-6 rounded-2xl border p-5 text-start shadow-sm" style={{ background: theme?.surface ?? "var(--chrome-surface)", borderColor: replyAccent ? `${replyAccent}55` : theme?.gold ? `${theme.gold}44` : "var(--gold-hairline)", ...(replyComp ? { "--occ-accent": replyAccent ?? theme?.gold ?? "var(--brand-gold-deep)" } as React.CSSProperties : {}) }}>
            {replyComp && (
              <h2 className="eyebrow mb-4" style={{ color: !dark && replyAccent ? replyAccent : undefined }}>
                <span aria-hidden className={`${ceremonyStyles.chapterMarker} ${replyMarker}`} />
                {dict.invitationReplyVerb}
              </h2>
            )}
            <label className="block">
              <span className="text-xl font-extrabold tracking-tight">{dict.registerName}</span>
              <span className="mt-1 block text-[13px] opacity-80">{dict.registerHint}</span>
              <input
                id="rsvp-name"
                value={name}
                onChange={(e) => { setName(e.target.value); if (e.target.value.trim()) setNameError(false); }}
                dir="auto"
                autoComplete="name"
                aria-invalid={nameError || undefined}
                aria-describedby={nameError ? "rsvp-name-error" : undefined}
                onKeyDown={(e) => {
                  if (e.key === "Enter") register();
                }}
                className="mt-3 w-full rounded-xl border px-4 py-3 text-base"
                style={{ background: theme?.surface ?? "var(--chrome-surface)", borderColor: theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}
              />
            </label>
            {nameError && (
              <p id="rsvp-name-error" role="alert" className="mt-2 text-sm font-semibold" style={{ color: "var(--chrome-danger)" }}>
                {dict.nameRequired} — {dict.nameRequiredWhy}
              </p>
            )}
            {event.hallSections && attending === true && (
              <fieldset className="mt-4">
                <legend className="text-sm font-semibold">{dict.sepHallsChoose}</legend>
                <div className="mt-2 flex gap-2">
                  {event.hallSections.map((s) => (
                    <button key={s.id} type="button" onClick={() => setSectionId(s.id)} aria-pressed={sectionId === s.id}
                      className={sectionId === s.id ? "btn-gold flex-1 rounded-full px-4 py-2.5 text-sm font-bold" : "flex-1 rounded-full border px-4 py-2.5 text-sm font-semibold"}
                      style={sectionId === s.id ? undefined : { borderColor: theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}>
                      {lang === "ar" ? s.labelAr : s.labelEn}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="mt-4">
              <div className="flex gap-2">
                <button type="button" onClick={() => setAttending(true)} aria-pressed={attending === true} className={attending === true ? "btn-gold min-h-11 flex-1 rounded-full px-4 py-2.5 text-sm font-bold" : "min-h-11 flex-1 rounded-full border px-4 py-2.5 text-sm font-bold"} style={attending === true ? undefined : { borderColor: replyAccent ? `${replyAccent}66` : theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}>{acceptLabel}</button>
                <button type="button" onClick={() => setAttending(false)} aria-pressed={attending === false} className={attending === false ? "btn-gold min-h-11 flex-1 rounded-full px-4 py-2.5 text-sm font-bold" : "min-h-11 flex-1 rounded-full border px-4 py-2.5 text-sm font-bold"} style={attending === false ? undefined : { borderColor: replyAccent ? `${replyAccent}66` : theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}>{declineLabel}</button>
              </div>
              {attending === true && (
                <div className="mt-4">
                  <span className="text-sm font-semibold">{dict.filmHowMany}</span>
                  <div className="mt-2 flex items-center gap-3">
                  <button type="button" aria-label={dict.stepperFewer} onClick={() => setPartySize(Math.max(1, partySize - 1))} className="h-11 w-11 rounded-full border text-lg font-bold" style={{ borderColor: theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}>−</button>
                  <span className="min-w-8 text-center text-2xl font-bold">{partySize.toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}</span>
                  <button type="button" aria-label={dict.stepperMore} onClick={() => setPartySize(Math.min(20, partySize + 1))} className="h-11 w-11 rounded-full border text-lg font-bold" style={{ borderColor: theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}>+</button>
                </div>
                  {/* Plain-words echo (agentic6 A): the bare number left a
                    solo guest unsure whether 1 meant just them or them
                    plus one — say who is counted. */}
                  <p className="mt-1.5 text-sm font-semibold" aria-live="polite">{formatPartyEcho(partySize, lang)}</p>
                </div>
              )}
            </div>
            {alreadyReplied && (
              <div className="mt-4 rounded-2xl border p-4 text-center" style={{ borderColor: theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}>
                <p className="text-sm font-bold">{dict.alreadyRepliedTitle}</p>
                <p className="mt-1 text-sm opacity-80">{dict.alreadyRepliedWhy}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { setAlreadyReplied(false); void register(true); }}
                  className="pill-action mt-3 min-h-11 rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: theme?.gold ? `${theme.gold}66` : "var(--gold-hairline-strong)" }}
                >
                  {dict.alreadyRepliedDistinct}
                </button>
              </div>
            )}
            {error && (
              <ErrorNotice
                title={error.title}
                reason={error.reason}
                action={error.action}
                onDismiss={() => setError(null)}
              />
            )}
            <button
              type="button"
              onClick={() => void register()}
              disabled={busy || !name.trim() || attending === null || (!!event.hallSections && attending === true && !sectionId)}
              className="btn-gold mt-4 min-h-12 w-full rounded-full px-6 py-3.5 text-sm font-bold"
            >
              {busy ? dict.pendingRegistering : filmPhase === "invitation" ? dict.filmReplyButton : dict.registerButton}
            </button>
            {/* A disabled button must say why (v1.2 — P1-4): the button
                is grey until a name is typed, and the line says so. */}
            {!busy && (!name.trim() || attending === null) && (
              <p className="mt-2 text-center text-sm opacity-70">{!name.trim() ? dict.enterNameFirst : dict.chooseReplyFirst}</p>
            )}
          </div>
          )}
          {/* R2-6: quiet recovery link — never while the envelope
              is sealed or still loading (it read as the page). */}
          {!openingClosed && repliesOpen && (
          <p className="mt-6 text-center text-sm">
            <Link href={recoverHref(eventId)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {dict.landingLostLink}
            </Link>
          </p>
          )}
        </section>
      </div>
    </main>
  );
}
