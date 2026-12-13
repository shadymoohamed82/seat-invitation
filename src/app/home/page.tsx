import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { DEMO_EVENT_ID } from "@/features/events";
import {
  formatHomeNeed,
  getHomeTemplates,
  getOrganizerHome,
  type HomeNeed,
  type HomeVenueMap,
} from "./organizer-home";
import { getOrganizerProfile } from "@/features/organizer";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import { listVenues } from "@/features/seating";
import { toTablePreviews } from "@/lib/shared/table-preview";
import HostHeader from "@/components/HostHeader";
import { AiAssistantRegistration } from "@/features/ai-assistant";
import EventCard from "./EventCard";
import HomeNeedsYou from "./HomeNeedsYou";
import HomeProfile from "./HomeProfile";
import HomeSignInForm from "./HomeSignInForm";
import HomeTemplates from "./HomeTemplates";
import HomeDivision from "./HomeDivision";
import HomeHalls from "./HomeHalls";
import { listHalls } from "@/features/halls";
import { homeEventSearchText } from "./home-division";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.homeTitle} — ${dict.brand}` };
}

/**
 * Organizer Home (Phase 4, O2 — Direction 1): a signed-in host's
 * events, upcoming first, past below — Direction B event cards.
 *
 * The public home page (/) stays exactly as it is: the demo hero is
 * the front door for anonymous visitors. This route is the private
 * list for hosts with an account. A visitor without a session gets
 * the sign-in / create-account path plus the claim explanation —
 * never a dead end, never a list: the list is scoped to the account
 * (listVisibleEvents), and an anonymous caller has no scope.
 *
 * Counts are loaded fresh on open (server render, force-dynamic):
 * there is no client fetch, no cache, nothing to go stale.
 */
export default async function OrganizerHomePage() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // A dead / expired session token resolves to null — anonymous,
  // exactly like the GET /api/events precedent (never an error).
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value,
  );

  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
      <HostHeader
        eyebrow={dict.brand}
        title={session ? dict.homeTitle : dict.homeSignedOutTitle}
        subline={session ? dict.homeIntro : dict.homeSignedOutWhat}
      />

      {!session ? (
        <>
          {/* Step 7 (integration round, F P10): one line of ceremony
              above the sign-in card — the product seal (the locked
              monogram 'M') + one line. The sign-in form itself is
              untouched. */}
          <div className="mt-8 flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border font-serif text-xl font-bold"
              style={{ borderColor: "#C9A227", color: "#C9A227", background: "#171310" }}
            >
              M
            </span>
            <p className="font-serif text-xl font-semibold">
              {dict.homeSignedOutCeremony}
            </p>
          </div>
          {/* Details Wave 1 (Slice 4, Wave 0 §5.4): actions first —
              a signed-out visitor can start an event or explore
              the demo without scrolling past the sign-in form.
              Sign-in stays one glance below for returning hosts. */}
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/events/new"
              className="btn-gold rounded-full px-5 py-3 text-sm font-bold tracking-wide"
            >
              {dict.newEvent}
            </Link>
            <Link
              href={`/events/${DEMO_EVENT_ID}`}
              className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.exploreDemo}
            </Link>
          </div>
          <HomeSignInForm />
          {/* Step 1 (integration round, defect (d)): templates had
              no entry point on the anonymous home — the list is
              private, but the path to it is discoverable now: sign
              in above, and the list appears. */}
          <section
            className="mt-8 rounded-2xl border p-5"
            style={{ borderColor: "#C9A22744" }}
            aria-label={dict.homeTemplatesTitle}
          >
            <h2 className="font-serif text-2xl font-semibold">
              {dict.homeTemplatesTitle}
            </h2>
            <p className="mt-1 text-sm leading-relaxed opacity-70">
              {dict.homeTemplatesSignInWhat}
            </p>
            <a
              href="#signin"
              className="mt-3 inline-block rounded-full border px-4 py-2 text-sm font-bold"
            >
              {dict.homeTemplatesSignInAction}
            </a>
          </section>
        </>
      ) : (
        <SignedInHome accountId={session.account.id} />
      )}
    </main>
  );
}

async function SignedInHome({ accountId }: { accountId: string }) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const home = await getOrganizerHome(accountId, lang);
  // Phase 4 (O3): the account's own templates, surfaced below the
  // events — the reuse source next to the reuse source (past
  // events carry Duplicate; templates carry "Use for a new event").
  // Loaded fresh here, like the counts: no cache, nothing to go
  // stale. The section hides itself when the account has none.
  const templates = await getHomeTemplates(accountId);
  // Phase 4 (O4): the account's own organizer profile — the
  // summary card above the events. Loaded fresh, like the counts.
  const profile = await getOrganizerProfile(accountId);
  // Wave 3 Slice 3: the account's own halls for the My halls
  // division (owner-scoped in SQL; another host's halls never ride).
  const halls = await listHalls(accountId);

  // Step 7 (integration round, F P3): the mini twin maps for the
  // event cards and the template rows — the /events/new pattern
  // (table-only previews from the same layout data the booking
  // engine uses), scoped to the venue ids THIS page's events and
  // templates reference. A custom venue belonging to another
  // host's event never rides in the payload (the v2.4.1 rule).
  const neededVenueIds = new Set<string>();
  for (const e of [...home.upcoming, ...home.past]) {
    if (e.venueId) neededVenueIds.add(e.venueId);
  }
  for (const t of templates) {
    if (t.venueId) neededVenueIds.add(t.venueId);
  }
  const venueMaps: Record<string, HomeVenueMap> = {};
  for (const v of await listVenues()) {
    if (!neededVenueIds.has(v.id)) continue;
    venueMaps[v.id] = {
      tables: toTablePreviews(layoutTablesForVenue(v)),
      theme: v.theme,
      features: v.features,
    };
  }

  // "Needs you", aggregated across the upcoming events (proposal
  // §2a): each item names its event and links to that event's
  // dashboard section — never a dead count.
  const needHref = (need: HomeNeed): string =>
    need.kind === "deadline"
      ? `/events/${need.eventId}#meals`
      : `/events/${need.eventId}#non-responders`;
  const needItems = home.needs.map((need) => ({
    href: needHref(need),
    label: (
      <>
        <bdi>{need.eventName}</bdi>
        {" — "}
        {formatHomeNeed(need, dict, lang)}
      </>
    ),
  }));

  return (
    <>
      {/* The assistant registers on the signed-in home only: an
          anonymous visitor gets the sign-in path above, never the
          icon. The event list feeds the pickEvent cards. */}
      <AiAssistantRegistration
        pageKind="home"
        pageName={dict.homeTitle}
        events={[...home.upcoming, ...home.past].map((e) => ({
          id: e.id,
          name: e.name,
          date: e.date,
        }))}
      />
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/events/new"
          className="btn-gold rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          {dict.newEvent}
        </Link>
      </div>

      <HomeNeedsYou items={needItems} dict={dict} />

      <HomeProfile profile={profile} dict={dict} lang={lang} />

      {/* Details Wave 2, Slice 4 — the /home division: search +
          Upcoming | Finished segmented above the cards, My
          templates and My halls between the panels (templates
          above Finished, D14). Cards render here on the server
          (fresh counts) and travel as nodes with search text. */}
      {home.upcoming.length === 0 && home.past.length === 0 ? (
        <>
          <section
            className="mt-8 rounded-2xl border p-5"
            style={{ borderColor: "#C9A22744" }}
          >
            <h2 className="font-serif text-2xl font-semibold">
              {dict.homeNoEvents}
            </h2>
            <p className="mt-1 text-sm leading-relaxed opacity-70">
              {dict.homeNoEventsWhat}
            </p>
          </section>
          <HomeTemplatesSlot templates={templates} dict={dict} lang={lang} venueMaps={venueMaps} />
          <HomeHalls dict={dict} lang={lang} halls={halls} />
        </>
      ) : (
        <HomeDivision
          labels={{
            upcoming: dict.homeUpcoming,
            finished: dict.homeFinished,
            searchLabel: dict.homeSearchLabel,
            searchPlaceholder: dict.homeSearchPlaceholder,
            clear: dict.homeSearchClear,
            noUpcoming: dict.homeNoUpcoming,
            noFinished: dict.homeNoFinished,
            noResults: dict.homeNoSearchResults,
            allClients: dict.homeClientLabelAll,
          }}
          upcoming={home.upcoming.map((event) => ({
            id: event.id,
            clientLabel: event.clientLabel,
            searchText: homeEventSearchText(event),
            node: (
              <EventCard event={event} dict={dict} lang={lang} venueMaps={venueMaps} />
            ),
          }))}
          finished={home.past.map((event) => ({
            id: event.id,
            clientLabel: event.clientLabel,
            searchText: homeEventSearchText(event),
            node: (
              <EventCard event={event} dict={dict} lang={lang} venueMaps={venueMaps} />
            ),
          }))}
          templates={
            <HomeTemplatesSlot templates={templates} dict={dict} lang={lang} venueMaps={venueMaps} />
          }
          halls={<HomeHalls dict={dict} lang={lang} halls={halls} />}
        />
      )}
    </>
  );
}

/**
 * My templates in the division: the managed list when the
 * account has templates, an honest teaching empty state when
 * it has none — the section is part of the division either way,
 * never silently missing (audit Screen S3 empty copy).
 */
function HomeTemplatesSlot({
  templates,
  dict,
  lang,
  venueMaps,
}: {
  templates: Awaited<ReturnType<typeof getHomeTemplates>>;
  dict: ReturnType<typeof getDict>;
  lang: ReturnType<typeof parseLang>;
  venueMaps: Record<string, HomeVenueMap>;
}) {
  // Screen S3 division: Ready templates / My templates / My halls.
  // The ready starters live in the creation picker; this strip is
  // their named door from home, each linking its pre-loaded start.
  const ready = (
    <section
      className="mt-10 rounded-2xl border p-5"
      style={{ borderColor: "#C9A22744" }}
      aria-label={dict.homeReadyTemplatesTitle}
    >
      <h2 className="font-serif text-2xl font-semibold">
        {dict.homeReadyTemplatesTitle}
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {([
          ["builtin-annual-dinner", dict.starterAnnualDinnerName],
          ["builtin-wedding", dict.starterWeddingName],
          ["builtin-standing-reception", dict.starterStandingReceptionName],
          ["builtin-conference", dict.starterConferenceName],
        ] as const).map(([id, label]) => (
          <Link
            key={id}
            href={`/events/new?template=${id}`}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: "#C9A22788" }}
          >
            {label}
          </Link>
        ))}
      </div>
    </section>
  );
  if (templates.length > 0) {
    return (
      <>
        {ready}
        <HomeTemplates templates={templates} dict={dict} lang={lang} venueMaps={venueMaps} />
      </>
    );
  }
  return (
    <>
    {ready}
    <section
      className="mt-10 rounded-2xl border p-5"
      style={{ borderColor: "#C9A22744" }}
      aria-label={dict.homeTemplatesTitle}
    >
      <h2 className="font-serif text-2xl font-semibold">
        {dict.homeTemplatesTitle}
      </h2>
      <p className="mt-1 text-sm leading-relaxed opacity-70">
        {dict.homeTemplatesEmpty}
      </p>
    </section>
    </>
  );
}
