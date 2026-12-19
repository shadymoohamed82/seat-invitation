import type { Dict } from "@/lib/i18n-core";

/**
 * Signed-out anchor landing (clarity slice B).
 *
 * The landing organizer band links its tiles to /home#clients,
 * #calendar, #my-halls, #team and #repeat. Signed in, those are
 * the business sections. Signed out, only #my-halls existed —
 * the other four landed at the top of the page with no name and
 * no next step (a wayfinding dead end), and the band repeated
 * on this very page linked to the same missing anchors.
 *
 * This section replaces the band on signed-out /home: same tile
 * words, but each row IS its anchor, named, with one sign-in
 * next step for the whole panel. #my-halls keeps its own
 * section below. Nothing private renders here — these are the
 * public tile descriptions, never account data.
 *
 * Waheed: emotion before features (the band's own title), one
 * next step (sign in), choice diet (four quiet rows, no gold
 * competition with New event above).
 */
const ROWS: { id: string; titleKey: keyof Dict; whatKey: keyof Dict }[] = [
  { id: "clients", titleKey: "organizerTileClients", whatKey: "organizerTileClientsWhat" },
  { id: "calendar", titleKey: "organizerTileCalendar", whatKey: "organizerTileCalendarWhat" },
  { id: "team", titleKey: "organizerTileTeam", whatKey: "organizerTileTeamWhat" },
  { id: "repeat", titleKey: "organizerTileRepeat", whatKey: "organizerTileRepeatWhat" },
  // Shape S5: halls/templates shells left signed-out home; their
  // anchors live here as sign-in rows so no inbound link dead-ends.
  { id: "my-halls", titleKey: "homeHallsTitle", whatKey: "homeHallsSignedOut" },
  { id: "home-templates", titleKey: "templatesTitle", whatKey: "homeTemplatesSignInWhat" },
];

export default function HomeSignedOutAnchors({ dict }: { dict: Dict }) {
  return (
    <section id="organizer-tools" aria-label={dict.organizerBandTitle} className="home-anchor mt-10 scroll-mt-8">
      <p className="eyebrow eyebrow-gold">{dict.organizerBandEyebrow}</p>
      <h2 className="chrome-title mt-2 text-2xl">{dict.organizerBandTitle}</h2>
      <p className="chrome-ink-2 mt-1 max-w-xl text-sm leading-relaxed">
        {dict.organizerBandWhat}
      </p>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {ROWS.map((row) => (
          <li
            key={row.id}
            id={row.id}
            className="chrome-card home-anchor scroll-mt-8 p-4"
          >
            <h3 className="text-sm font-bold">{dict[row.titleKey]}</h3>
            <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
              {dict[row.whatKey]}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm">
        <a href="#signin" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          {dict.homeSignInHeading}
        </a>
      </p>
    </section>
  );
}
