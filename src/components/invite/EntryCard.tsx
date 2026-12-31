"use client";

/**
 * Guest journey, step 4 — the QR entry card (v2.8 Wave 2, §e.1).
 *
 * The card is a keepable artefact: it must read in 2 seconds, in a
 * queue, on a cracked screen, in either language — and survive as a
 * screenshot, which is the primary "keep". Fixed hierarchy, top to
 * bottom, nothing reordered without a design reason:
 *   1. event identity — gold "M" monogram seal + event name + date +
 *      time + venue, one line each, in the guest's language;
 *   2. guest name (largest text after the table) + party size;
 *   3. Table + Seat as the hero numbers, VIP gold crown here, and
 *      "Find my table" directly under it (only when onFindMyTable
 *      is passed — another engineer wires it in InviteFlow);
 *   4. meal, one line, in the guest's language, with the plate mark;
 *   5. QR large, high contrast, on white — always — + entry code
 *      under it in large type so the door can type it; in
 *      name-list mode (design-door-mode §2) there is no QR at all
 *      and the code is one quiet line instead.
 *   6. access note ONLY if present, as a quiet line.
 * Actions live BELOW the card, never on it: Add to calendar
 * (Google/.ics, guest's language), Change seat/meal before the
 * freeze (after the freeze the buttons are replaced by the plain
 * reason — existing behaviour, kept).
 *
 * NEVER on the card: host link/secret, recovery code, dashboard URL,
 * other guests' names, price, "powered by", countdown timer.
 * The card stays paper-white with dark ink in BOTH themes (the
 * .entry-ticket rule) — on a dark theme the event ink is light cream,
 * which would be unreadable on white (v1.2).
 *
 * Invite35 Lane D: the ticket is chrome (the guest's proof), not
 * wedding art for every occasion — neutral rounded card, sans
 * identity, proven ticket ink (no opacity-as-ink, no script), and
 * an optional artHeader slot at the top where a template may head
 * its ticket with its own art. Hierarchy/order unchanged; a
 * confirmation-only guest gets no perforation theatre.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { SansDigits } from "@/components/ui";
import { DelayedLoading, LoadingRegion, Skeleton } from "@/components/shared/loading";
import { googleCalendarUrl } from "@/lib/calendar";
import {
  formatEventDate,
  formatEventTime,
  formatPartyPeople,
  mealDisplayName,
  venueCity,
  venueName,
} from "@/lib/i18n-client";
import { resolveDisplayName } from "@/lib/shared/organizer-identity";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";
import OrganizerMark from "@/components/invite/OrganizerMark";
import ArchSealSuccess from "@/components/invite/motion/ArchSealSuccess";
import { SeatMascot } from "@/components/mascot";
import { CrownIcon, PlateIcon } from "@/components/icons";
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";

/**
 * L-06 (full-team round, Phase 2) + D11 (market readiness): the hero
 * table/seat numbers count up to their confirmed value over 600 ms
 * when the entry card arrives — a settle, not a fabrication.
 *
 * D11 gates the count-up on the real seat being LOADED: the count
 * runs ONLY on the empty → seat transition (the card first rendered
 * with no seat, then the seat arrived). A card that mounts WITH its
 * seat already known — the normal confirm flow, where InviteFlow
 * passes the booked seat straight in — renders the number statically
 * from the first paint: counting 00→06 there flashed "TABLE T-00 /
 * SEAT 0" for 600 ms after every confirm, a wrong seat on the
 * guest's own card. A seat-to-seat change (the change-seat flow)
 * also renders statically — counting through 00 would flash a
 * wrong seat again. Reduced-motion renders statically, as before.
 */
export function CountUp({ text }: { text: string }) {
  const match = text.match(/^(.*?)(\d+)(.*)$/);
  const target = match ? Number(match[2]) : null;
  const [shown, setShown] = useState<number | null>(target);
  // Was a real seat ever present? True from the first render that
  // carries one — so a mount WITH the seat never counts, and only
  // the empty → seat transition does.
  const hadSeatRef = useRef(target !== null);
  useEffect(() => {
    if (target === null) return;
    if (hadSeatRef.current) {
      // Already had a seat (mounted with it, or changed seats):
      // show the real number, never count through 00.
      setShown(target);
      return;
    }
    hadSeatRef.current = true;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    // 12 steps × 50 ms = 600 ms, the L-06 arrival — only now, when
    // the seat has just loaded onto a card that had none.
    const steps = 12;
    let step = 0;
    setShown(0);
    const id = window.setInterval(() => {
      step += 1;
      if (step >= steps) {
        window.clearInterval(id);
        setShown(target);
        return;
      }
      setShown(Math.round((target * step) / steps));
    }, 50);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  if (!match || target === null || shown === null) return <>{text}</>;
  const digits = String(shown).padStart(match[2].length, "0");
  // One string child, never three — adjacent fragment children make
  // renderToString emit <!-- --> separators ("T-<!-- -->01"), which
  // breaks indexOf checks on the card HTML and reads oddly in
  // copied text. A single string renders as one text node.
  return <>{`${match[1]}${digits}${match[3]}`}</>;
}

export default function EntryCard({
  guest,
  event,
  venue,
  theme,
  seatsSummary,
  qrUrl,
  qrFailed = false,
  token,
  onChangeSeat,
  onChangeMeal,
  awaitingApproval = false,
  onFindMyTable,
  onSeeHallAgain,
  directionsUrl,
  tableLabel,
  seatLabel,
  hasSeating: hasSeatingProp,
  organizer,
  artHeader,
}: {
  guest: Guest;
  event: Event;
  // Phase 3 (M3): null/undefined for a no-hall event — the venue
  // line hides when there is no venue.
  venue: Venue | null | undefined;
  theme: VenueTheme;
  seatsSummary: string;
  qrUrl: string | null;
  /** QR generation failed: no endless skeleton — code is fallback. */
  qrFailed?: boolean;
  token: string;
  /** v2.6 (P0-3): a confirmed guest changes seat/meal before the
      freeze — after it, the server refuses with a reason. */
  onChangeSeat?: () => void;
  onChangeMeal?: () => void;
  /** Design44 lane B: the public/general-link guest whose reply
   *  the host has not confirmed yet. The ticket surface is theirs
   *  to keep (event, own name, party), but nothing on it may
   *  pretend confirmation: no seat, no entry code, no QR, no
   *  "you're confirmed" words, no calendar/screenshot keep —
   *  even if a caller passes those props. The live waiting page
   *  swaps this for the confirmed card when the host confirms. */
  awaitingApproval?: boolean;
  /** v2.8 (§e.1): opens the map zoomed to this guest's table.
      Rendered only when passed — InviteFlow wires it. */
  onFindMyTable?: () => void;
  /** Slice E: hall-view guest (hall on, seating off) may look at the
   *  hall again from their card. Rendered only when passed. */
  onSeeHallAgain?: () => void;
  /** Design43 lane C: directions to the REAL place only — the
   *  caller resolves it via ticketDirectionsUrl (host maps link →
   *  typed place → custom-venue name+city; null for fictional
   *  built-in halls and when the host hid the location). Absent =
   *  no button, never an invented address or fake link. */
  directionsUrl?: string | null;
  /** Hero Table/Seat, rendered separately from seatsSummary when
      the caller knows them. When absent, the first seat of
      seatsSummary is split on " · " ("T-06 · Seat 1"). */
  tableLabel?: string;
  seatLabel?: string;
  /** Phase 3 (M7-FIX, D1): whether this event has seating. InviteFlow
      passes the authoritative hasSeating(event, tables); when a caller
      does not pass it, a venue + a hero table/seat on the card means
      seated, anything else means seatless — the door line under the
      card must never claim a table/seat that is not on it. */
  hasSeating?: boolean;
  /**
   * O5 (Phase 4, D3 / I-2): the SAME effective identity the
   * invitation renders — the host line sits under the event
   * identity, in the same order, or renders nothing when null.
   * The amendment (decision (b), 2026-12-08) adds the resolved
   * mark SMALL beside the host line (OrganizerMark, h-5 w-5, dark
   * ink on the paper-white ticket); the card hierarchy (seal +
   * event name → guest name → table/seat hero numbers → meal →
   * QR + code) is not reordered. Optional so older callers still
   * typecheck — absent reads as no host line.
   */
  organizer?: EffectiveOrganizerIdentity | null;
  /** Template art may head the ticket (photo/motif band). Chrome
   *  owns everything below it; absent = plain chrome identity. */
  artHeader?: ReactNode;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  const dateStr = formatEventDate(date, lang);
  const timeStr = formatEventTime(date, lang);

  // Hero Table + Seat: explicit props win; otherwise the first seat
  // of the summary ("T-06 · Seat 1" / "Row A · Seat 3").
  const firstSeat = seatsSummary.split(",")[0]?.trim() ?? "";
  const [summaryTable, summarySeat] = firstSeat.split(" · ");
  const heroTable = tableLabel ?? summaryTable ?? "";
  const heroSeat = seatLabel ?? summarySeat ?? "";
  const mealName = guest.meal
    ? mealDisplayName(event.mealOptions, event.mealOptionsAr, guest.meal, lang)
    : null;
  // VIP: the gold crown follows the guest's REAL VIP flag
  // (migration 007, set only by the two-tap VIP assign) — mode
  // 'assigned' alone is not VIP: bulk seating and suggestions also
  // assign, and those guests must not wear a crown.
  const isVip = guest.isVip;
  // Door mode (full-team round, Phase 2, design-door-mode §2):
  // in name-list mode the card changes, the journey does not.
  // No QR is rendered (no dead QR-shaped hole), the entry code
  // stays as one quiet line under the meal (it is still the
  // strongest identity check the door has), the name becomes the
  // largest text on the card (it is now the credential the guest
  // speaks aloud), and the table number grows — the card's job is
  // now "tell the door your name and find your table". Anything
  // that is not exactly 'name-list' reads as QR (the safe default,
  // same as ConfirmStep).
  const nameList = event.doorMode === "name-list";
  // M7-FIX (D1): seating for the door line — the explicit prop wins
  // (InviteFlow passes hasSeating(event, tables)); the fallback
  // derives it from what is actually on the card, so older callers
  // that pass no prop keep the old, true line for seated events.
  const hasSeating =
    hasSeatingProp ?? (venue != null && (heroTable !== "" || heroSeat !== ""));
  // Persona-true (Shady 2026-12-14): a wedding in the
  // confirmation-only shape (no seating, no meals, no QR) gets a
  // simple confirmation message — no QR, no entry-code line, no
  // door instruction. The guest has nothing to show.
  const simpleConfirmation = isSimpleConfirmation({
    eventType: event.eventType,
    doorMode: event.doorMode,
    hasSeating,
    mealCount: event.mealOptions.length,
  });
  // Secondary ticket ink as a real colour (ticket ink mixed toward
  // ticket paper), never opacity over an unknown ground.
  const ticketMuted =
    "color-mix(in srgb, var(--ticket-ink) 72%, var(--ticket-bg))";
  const accessNote =
    guest.accessRequest === "step-free"
      ? dict.ticketAccessStepFree
      : guest.accessRequest === "entrance"
        ? dict.ticketAccessEntrance
        : null;

  return (
    <section className="rise mt-4 text-center">
      {/* Transform3: the one watched moment — the arch draws
          itself, the seal stamps (~1.2s, reduced-motion static).
          Success is TEXT in the aria-live region, never motion
          alone. The teddy is never the wedding's face: weddings
          get the arch alone; other occasions keep his small
          success moment beside it. */}
      {!awaitingApproval && <ArchSealSuccess color={theme.gold} />}
      {!awaitingApproval && event.eventType !== "wedding" && (
        <div className="mb-2 flex justify-center">
          <SeatMascot state="success" size={64} />
        </div>
      )}
      <div aria-live="polite">
        {/* One chrome voice for confirmed and waiting alike; the
            eyebrow rides the ground's proven muted pair. */}
        <p className="eyebrow" style={{ color: theme.muted }}>
          {awaitingApproval ? dict.waitingApprovalTitle : dict.youAreIn}
        </p>
        <h2 className="mt-2 font-extrabold tracking-tight text-4xl leading-tight">
          {awaitingApproval ? dict.waitingApprovalWhy : dict.seeYouThere}
        </h2>
      </div>
      <div
        className="entry-ticket mx-auto mt-6 max-w-sm overflow-hidden border px-6 pb-6 pt-6"
        style={{
          borderColor:
            "color-mix(in srgb, var(--ticket-ink) 22%, var(--ticket-bg))",
          color: "var(--ticket-ink)",
          borderRadius: "1.5rem",
          boxShadow: "0 24px 48px -24px rgba(59,42,30,.45)",
        }}
      >
        {artHeader ? (
          <div data-ticket-art-header className="-mx-6 -mt-6 mb-5 overflow-hidden">
            {artHeader}
          </div>
        ) : null}
        {/* (1) Event identity — name + date + time + venue. */}
        <p className="break-words text-2xl font-extrabold leading-snug tracking-tight [overflow-wrap:anywhere]">
          <SansDigits text={event.name} />
        </p>
        <p className="mt-2 text-sm" style={{ color: ticketMuted }}>
          <bdi>{dateStr}</bdi>
        </p>
        <p className="mt-0.5 text-sm" style={{ color: ticketMuted }}>
          <span dir="ltr">{timeStr}</span>
        </p>
        {/* Phase 3 (M3): no venue line for a no-hall event. */}
        {venue && (
          <p className="mt-0.5 break-words text-sm [overflow-wrap:anywhere]" style={{ color: ticketMuted }}>
            <SansDigits text={venueName(venue, lang)} />
            {venueCity(venue, lang) && (
              <>
                {" · "}
                <SansDigits text={venueCity(venue, lang)} />
              </>
            )}
          </p>
        )}
        {/* O5 (D3 / I-2) + amendment (decision (b), 2026-12-08):
            the host line, under the event identity — the same line
            the invitation shows, in the same order, with the
            resolved mark SMALL beside it (OrganizerMark, h-5 w-5).
            The card is paper-white with dark ink in BOTH themes,
            so the line reads in the card ink (not gold — gold text
            on white is ~2.9:1, unreadable at this size) and the
            mark renders in the same dark ink; the accent still
            reaches the card through the gold spots (the dividers,
            the border, the crown). The mark itself is full-strength
            ink (it is 20 px; dimming it would blur it) while the
            text keeps the muted ticket ink. The card hierarchy
            (seal + event name → guest name → table/seat hero
            numbers → meal → QR + code) is not reordered. */}
        {organizer &&
          (() => {
            const name = resolveDisplayName(organizer, lang);
            if (!name.value) return null;
            return (
              <p className={`mt-2 flex items-center justify-center gap-1.5 text-xs ${lang === "ar" ? "" : "tracking-wide"}`}>
                <OrganizerMark organizer={organizer} lang={lang} tone="dark" />
                <span style={{ color: ticketMuted }}>
                  {dict.profileHostedBy}{" "}
                  <bdi className="font-bold">{name.value}</bdi>
                </span>
              </p>
            );
          })()}

        <div className="mx-auto my-4 h-px w-24" style={{ background: "color-mix(in srgb, var(--ticket-ink) 22%, var(--ticket-bg))" }} aria-hidden />

        {/* (2) Guest name + party size. In name-list mode the name
            is the credential the guest speaks aloud, so it is the
            largest text on the card. */}
        <p
          dir="auto"
          className={`break-words font-extrabold tracking-tight leading-tight [overflow-wrap:anywhere] ${
            nameList || awaitingApproval ? "text-4xl" : "text-3xl"
          }`}
        >
          <SansDigits text={guest.name} />
        </p>
        {guest.partySize > 1 && (
          <p dir="auto" className="mt-1 break-words text-sm font-semibold [overflow-wrap:anywhere]" style={{ color: ticketMuted }}>
            {/* One count (agentic6 A): "Party of 2 — Sara + 1" said
                the same fact twice in two numbers. */}
            {formatPartyPeople(guest.partySize, lang)}
          </p>
        )}

        {/* (3) Table + Seat — the hero numbers. In name-list mode
            the table number grows: the card's job is now "tell the
            door your name and find your table". */}
        {!awaitingApproval && (heroTable || heroSeat) && (
          <div className="mt-4">
            <div className="flex items-end justify-center gap-4">
              {heroTable && (
                <span className="text-center">
                  <span className={`block text-xs font-bold ${lang === "ar" ? "" : "tracking-[0.25em] uppercase"}`} style={{ color: ticketMuted }}>
                    {dict.table}
                  </span>
                  <span
                    className={`block font-bold leading-tight tabular-nums ${
                      nameList ? "text-6xl" : "text-5xl"
                    }`}
                    dir="ltr"
                  >
                    <CountUp text={heroTable} />
                  </span>
                </span>
              )}
              {heroSeat && (
                <span className="text-center">
                  <span className={`block text-xs font-bold ${lang === "ar" ? "" : "tracking-[0.25em] uppercase"}`} style={{ color: ticketMuted }}>
                    {dict.seat}
                  </span>
                  <span className="block text-2xl font-bold leading-tight tabular-nums" dir="ltr">
                    <CountUp text={heroSeat} />
                  </span>
                </span>
              )}
              {isVip && (
                <span role="img" style={{ color: theme.gold }} title={dict.vipReserved} aria-label={dict.vipReserved}>
                  <CrownIcon className="mb-1 h-7 w-7" />
                </span>
              )}
            </div>
            {onFindMyTable && (
              <button
                type="button"
                onClick={onFindMyTable}
                className="mt-3 inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
                style={{ borderColor: ticketMuted, color: "var(--ticket-ink)" }}
              >
                {dict.findMyTable}
              </button>
            )}
          </div>
        )}

        {/* (4) Meal — one line, guest's language. */}
        {!awaitingApproval && mealName && (
          <p className="mt-4 flex items-center justify-center gap-2 text-sm font-semibold">
            <PlateIcon className="h-4 w-4" />
            {mealName}
          </p>
        )}

        {/* Perforated stub line: the tear-off edge between the
            keepsake (identity, name, seat) and the door section.
            Absent for a simple confirmation — no stub, no theatre. */}
        {!simpleConfirmation && !awaitingApproval && guest.entryCode && (
          <div data-ticket-perforation aria-hidden className="relative -mx-6 my-5">
            <div className="border-t-2 border-dashed" style={{ borderColor: "color-mix(in srgb, var(--ticket-ink) 30%, var(--ticket-bg))" }} />
            {/* No .entry-ticket class here: its position:relative
                (globals, after @tailwind utilities) overrides
                .absolute and threw the diamond to the card edge.
                Paper ground inline instead, masking the dashes. */}
            <span
              className="absolute left-1/2 top-1/2 block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border"
              style={{ background: "var(--vivid)", borderColor: "var(--vivid-deep)", boxShadow: "0 0 0 6px var(--ticket-bg)" }}
            />
          </div>
        )}

        {/* (5) QR on white, always — + entry code under it. In
            name-list mode there is NO QR: no image, no fetch, no
            "loading" placeholder — and the code is one quiet line
            instead of the large type, the fallback proof (§6), not
            the hero. */}
        {awaitingApproval || simpleConfirmation || !guest.entryCode ? null : nameList ? (
          <p className="mt-4 text-sm" style={{ color: ticketMuted }}>
            {dict.ticketCodeIfAsked}{" "}
            <span className="whitespace-nowrap font-mono font-bold" dir="ltr">
              {guest.entryCode}
            </span>
          </p>
        ) : (
          <>
            {qrUrl ? (
              <img src={qrUrl} alt={`${dict.entryCode}: ${guest.entryCode}`} width={224} height={224} className="mx-auto h-56 w-56" />
            ) : qrFailed ? null : (
              <DelayedLoading>
                <LoadingRegion label={dict.invitationOnItsWay} className="mx-auto h-56 w-56">
                  <Skeleton className="h-56 w-56 rounded-2xl" />
                </LoadingRegion>
              </DelayedLoading>
            )}
            <p className="mt-4 font-mono text-2xl font-bold tracking-[0.2em]" dir="ltr">
              {guest.entryCode}
            </p>
          </>
        )}

        {/* (6) Access note — only if present, as a quiet line. */}
        {accessNote && (
          <p className="mt-3 text-sm" style={{ color: ticketMuted }}>{accessNote}</p>
        )}
      </div>

      {/* (7) Actions BELOW the card, never on it. In name-list mode
          the line tells the guest what the night asks of them.
          M7-FIX (D1): the table/seat claim is gated on seating too —
          a seatless name-list guest gets the list line, never a
          table/seat that is not on their card. */}
      <p className="mt-4 text-sm leading-relaxed" style={{ color: theme.muted }}>
        {awaitingApproval
          ? dict.waitingApprovalNext
          : simpleConfirmation
            ? dict.ticketConfirmedSimple
            : nameList
              ? hasSeating
                ? dict.ticketTellName
                : dict.ticketTellNameSeatless
              : dict.showAtDoor}
      </p>
      {/* Design43 lane C: night-of actions below the card, 44px.
          Directions only with a real place behind it; the keep is
          honest screenshot guidance — no save-as-image button: we
          have no DOM-to-image renderer in the guest bundle, and a
          hand-drawn second ticket could drift from this one (seat,
          code, Arabic shaping) exactly when the door reads it. The
          screenshot of THIS card is the keepsake, QR included. */}
      {(directionsUrl || (onSeeHallAgain && !onFindMyTable)) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {directionsUrl && (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="chrome-btn-secondary inline-flex min-h-11 items-center px-4 py-2 text-sm"
            >
              {dict.filmDirections}
            </a>
          )}
          {onSeeHallAgain && !onFindMyTable && (
            <button
              type="button"
              onClick={onSeeHallAgain}
              className="chrome-btn-secondary inline-flex min-h-11 items-center px-4 py-2 text-sm"
            >
              {dict.view3D}
            </button>
          )}
        </div>
      )}
      {!awaitingApproval && !simpleConfirmation && guest.entryCode && (
        <p className="mt-3 text-sm leading-relaxed" style={{ color: theme.muted }}>{dict.ticketKeepScreenshot}</p>
      )}
      {!awaitingApproval && (onChangeSeat || onChangeMeal) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {onChangeSeat && (
            <button
              type="button"
              onClick={onChangeSeat}
              className="chrome-btn-secondary inline-flex min-h-11 items-center px-4 py-2 text-sm"
            >
              {dict.changeMySeat}
            </button>
          )}
          {onChangeMeal && (
            <button
              type="button"
              onClick={onChangeMeal}
              className="chrome-btn-secondary inline-flex min-h-11 items-center px-4 py-2 text-sm"
            >
              {dict.changeMyMeal}
            </button>
          )}
        </div>
      )}
      {/* Cohesion22: calendar is a keepsake extra, not two
          full-width choices under the ticket — one quiet row. */}
      {!awaitingApproval && (
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
        <a
          href={googleCalendarUrl(event, venue, guest, seatsSummary, lang, dict)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
        >
          {dict.addToCalendarGoogle}
        </a>
        <a
          href={`/api/invite/${token}/ics`}
          download
          className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
        >
          {/* v2.5 (B): ".ics" rides in its own LTR span — at the end
              of the Arabic label it used to render as "ics.". */}
          {dict.addToCalendarFile.split(".ics")[0]}
          <span dir="ltr">.ics</span>
        </a>
      </div>
      )}
    </section>
  );
}
