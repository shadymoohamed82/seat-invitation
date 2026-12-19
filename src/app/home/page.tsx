import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { DEMO_EVENT_ID } from "@/features/events";
import { formatHomeNeed, getHomeTemplates, getOrganizerHome } from "./organizer-home";
import type { HomeNeed, HomeVenueMap } from "./organizer-home";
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
import { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
import { listSharedWithMe } from "@/features/team";
import ClaimLegacyEvent from "./ClaimLegacyEvent";
import HomeShared from "./HomeShared";
import Reveal from "@/components/design/Reveal";
import EditionRibbon from "@/components/design/EditionRibbon";
import HomeBusiness from "./HomeBusiness";
import HomeCommandPalette from "./HomeCommandPalette";
import { ContextualHint, TeachingEmptyState } from "@/components/help";
import { EMPTY_COPY } from "@/lib/help-journeys";
import HomeSignedOutAnchors from "./HomeSignedOutAnchors";
import HomeBusinessNav from "./HomeBusinessNav";
import { redirect } from "next/navigation";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import { authBetterEnabled } from "@/lib/shared/auth-better-mode";
import { isOperatorAccount } from "@/lib/shared/operator-flag";
import { publishHrefFor, safeNextPath } from "@/lib/shared/self-serve-journey";
import { listUnpublishedDrafts } from "@/features/access";
import { deriveHomePersona, resolveHomeView } from "@/lib/shared/home-persona";
import SmartStrip from "./SmartStrip";
import TodayHero from "./TodayHero";
import { deriveToday, TODAY_COPY } from "./today-model";
import { loadPreparedCounts } from "./today-data";
import { loadSmartSuggestions } from "./smart-strip-data";

export const dynamic = "force-dynamic";

/**
 * UX-A local copy (platform-map pattern; dicts at cap, one
 * language rendered): the signed-out home used to present the
 * professional shells (organiser tools / halls / templates) as
 * equal divisions beside start + sign-in, and offered the sample
 * with no explanation. Simple first now: start or sign in; the
 * professional preview is one collapsed disclosure; the sample
 * says what it is where it is offered.
 */
const UX_A = {
  en: {
    demoExplained:
      "The sample is a sample company dinner — not a real event. Look around as its organiser; anything you try resets every day.",
    professionalPreview: "Organising often? See the tools inside your account",
  },
  ar: {
    demoExplained:
      "النموذج ده عشاء شركة تجريبي — مش مناسبة حقيقية. اتفرج عليه كمنظّم، وأي حاجة تجربها بتتصفّر كل يوم.",
    professionalPreview: "بتنظّم كتير؟ شوف الأدوات اللي جوه حسابك",
  },
} as const;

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
export default async function OrganizerHomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; view?: string }>;
}) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // A dead / expired session token resolves to null — anonymous,
  // exactly like the GET /api/events precedent (never an error).
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value,
  );
  // Market journey: register intent survives the wall — a visitor
  // headed somewhere specific (template, hall builder, team
  // invite) lands back there after signing in, never re-navigates.
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  if (session && nextPath) redirect(nextPath);

  return (
    <main className="rise core-motion shape-shell shape-home ai-icon-safe-area pt-8">
      {!session ? (
        <>
          <HostHeader
            eyebrow={dict.brand}
            title={dict.homeSignedOutTitle}
            subline={dict.homeSignedOutWhat}
          />
          {/* Comprehension B: the division map first — a stranger
              sees the whole page named in plain words (start,
              sign in, organizer tools, halls, templates) and can
              jump to their division instead of reading a stack. */}
          <HomeBusinessNav
            label={dict.homeTitle}
            items={[
              { href: "#start", label: dict.newEvent },
              { href: "#signin", label: dict.homeSignInHeading },
            ]}
          />
          {/* Division 1 — start. The ceremony line is this
              division's heading (emotion first), one gold next
              step, the sample and CmdK quiet beside it. */}
          <section id="start" className="chrome-card home-anchor shape-home-start scroll-mt-8" aria-label={dict.newEvent}>
            <h2 className="font-serif text-2xl font-semibold">{dict.homeSignedOutCeremony}</h2>
            <p className="mt-1 max-w-xl text-sm leading-relaxed chrome-ink-2">{dict.homeStarterWhat}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link
                href="/events/new"
                className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold tracking-wide"
              >
                {dict.newEvent}
              </Link>
              <Link
                href={`/events/${DEMO_EVENT_ID}`}
                className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-semibold"
              >
                {dict.exploreDemo}
              </Link>
              {/* CmdK accelerator — signed-out items are public places only. */}
              <HomeCommandPalette signedIn={false} />
            </div>
            <p data-home-demo-explained className="mt-3 max-w-xl text-sm leading-relaxed chrome-ink-2">
              {UX_A[lang].demoExplained}
            </p>
          </section>
          {/* Division 2 — sign in (returning hosts), with the
              claim explanation grouped under it: sign in here,
              then bring an older event into the account. */}
          <section aria-label={dict.homeSignInHeading}>
            <HomeSignInForm
              nextPath={nextPath}
              socialSignInEnabled={authBetterEnabled()}
            />
            <p className="mt-4 max-w-xl text-sm leading-relaxed chrome-ink-2">
              {dict.homeClaimSignedOut}
            </p>
          </section>
          {/* Shape S5: signed-out home is start + sign-in, not a
              second landing. The journey and the halls/templates
              shells left; professional tools stay one collapsed
              preview whose rows carry every legacy anchor
              (#clients #calendar #team #repeat #my-halls
              #home-templates) as sign-in rows. */}
          <details data-professional-preview className="chrome-card mt-10 p-5">
            <summary className="cursor-pointer list-none text-sm font-bold [&::-webkit-details-marker]:hidden">
              {UX_A[lang].professionalPreview}
              <span aria-hidden="true" className="ms-2">⌄</span>
            </summary>
          <Reveal><HomeSignedOutAnchors dict={dict} /></Reveal>
          </details>
          <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link href="/help" className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterHelp}</Link>
            <Link href="/privacy" className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterPrivacy}</Link>
          </p>
        </>
      ) : (
        <SignedInHome accountId={session.account.id} requestedView={params.view} />
      )}
    </main>
  );
}

async function SignedInHome({
  accountId,
  requestedView,
}: {
  accountId: string;
  requestedView?: string;
}) {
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
  const isOperator = await isOperatorAccount(accountId);
  // Wave 3 Slice 3: the account's own halls for the My halls
  // division (owner-scoped in SQL; another host's halls never ride).
  const halls = await listHalls(accountId);
  // Slice 6: team events shared with this account (flag-gated;
  // [] while off, so today's home is unchanged).
  const shared = teamWorkspacesEnabled() ? await listSharedWithMe(accountId) : [];
  // Market journey: a draft's publish entry on its home card —
  // owner-scoped draft list, flag-gated (off = no read, no entry).
  const draftIds = accessFunnelEnabled()
    ? new Set((await listUnpublishedDrafts(accountId)).map((d) => d.eventId))
    : new Set<string>();
  const publishHref = (eventId: string) =>
    publishHrefFor({
      funnelEnabled: accessFunnelEnabled(),
      eventId,
      isDraft: draftIds.has(eventId),
    });

  // Persona-true /home: derive the variant from the account's own
  // events/types + explicit business signals (home-persona.ts).
  // A couple/family (or a brand-new account) gets the calm home —
  // no Clients/Team/Repeat, no client-label editor, no organizer
  // profile push, no My halls shell. An organizer/company/
  // conference/hall account keeps the full business home exactly
  // as before. ?view= is the deliberate door between the two;
  // presentation only, nothing stored, no flag involved.
  const persona = deriveHomePersona({
    events: [...home.upcoming, ...home.past],
    hasOwnHalls: halls.length > 0,
    hasOrganization: Boolean(
      profile?.organizationName?.trim() || profile?.organizationNameAr?.trim(),
    ),
    hasSharedEvents: shared.length > 0,
  });
  const business = resolveHomeView(persona, requestedView) === "business";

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
  const suggestions = await loadSmartSuggestions(accountId, lang, home.upcoming[0] ?? null, home.needs);
  // Shape S5: prepared-and-waiting counts (read-only, no sweep).
  const today = deriveToday({
    upcoming: home.upcoming,
    needs: home.needs,
    prepared: await loadPreparedCounts(accountId),
  });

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
      <HostHeader
        eyebrow={dict.brand}
        title={TODAY_COPY[lang].title}
        subline={
          business
            ? dict.organizerHomeWhat
            : persona === "starter"
              ? dict.homeStarterWhat
              : dict.homePersonalWhat
        }
        spineVariant={business ? "business" : "personal"}
      />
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
      {/* Shape S5 Today: hero (tonight/next + one gold step +
          prepared-waiting) first, needs under it, occasions
          next, rooms (business/halls/templates) below occasions.
          Persona-true: a couple gets hero + needs + occasions,
          no business/hall ghosts. */}
      <TodayHero today={today} lang={lang} newOccasionLabel={dict.newEvent} />
      {/* Shape S10: one contextual hint at a time, dismissible,
          never repeats; organizer room only, and only once an
          occasion exists (Today + empty state teach the first). */}
      {home.upcoming.length + home.past.length > 0 && (
        <ContextualHint surface="home" />
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {/* CmdK accelerator — own events + places, never the nav. */}
        <HomeCommandPalette
          signedIn
          showHalls={business}
          events={[...home.upcoming, ...home.past].map((e) => ({
            id: e.id,
            name: e.name,
          }))}
        />
        {business && teamWorkspacesEnabled() && (
          <Link
            href="/team"
            className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-semibold"
          >
            {dict.teamHomeEntry}
          </Link>
        )}
      </div>

      {!business && (
        <HomeBusinessNav
          label={dict.homePersonalNav}
          items={[
            { href: "#home-needs", label: dict.needsYouTitle },
            { href: "#events", label: dict.homePersonalNav },
          ]}
        />
      )}

      <Reveal><HomeNeedsYou items={needItems} dict={dict} /></Reveal>
      {suggestions.length > 0 && (
        <SmartStrip lang={lang} suggestions={suggestions} />
      )}

      <HomeShared shared={shared} dict={dict} />

      {/* My events / My occasions division: search + Upcoming |
          Finished above the cards, templates and halls between
          the panels (templates above Finished). Cards render on
          the server (fresh counts) as nodes with search text. */}
      <div id="events" className="mt-10 scroll-mt-8">
      <h2 className="chrome-title text-2xl">{business ? dict.homeTitle : dict.homePersonalNav}</h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed chrome-ink-2">{dict.homeIntro}</p>
      {home.upcoming.length === 0 && home.past.length === 0 ? (
        <TeachingEmptyState
          title={EMPTY_COPY[lang].occasionsTitle}
          example={EMPTY_COPY[lang].occasionsExample}
          action={{ href: "/studio", label: EMPTY_COPY[lang].occasionsAction }}
          secondary={{ href: "/templates/sample/wedding", label: EMPTY_COPY[lang].occasionsSample }}
        />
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
            allClients: business ? dict.homeClientLabelAll : undefined,
          }}
          upcoming={home.upcoming.map((event, i) => ({
            id: event.id,
            clientLabel: business ? event.clientLabel : null,
            searchText: homeEventSearchText(event),
            node: (
              <Reveal delay={Math.min(i, 5) * 70}>
                <EventCard event={event} dict={dict} lang={lang} venueMaps={venueMaps} publishHref={publishHref(event.id)} showClientLabel={business} />
              </Reveal>
            ),
          }))}
          finished={home.past.map((event, i) => ({
            id: event.id,
            clientLabel: business ? event.clientLabel : null,
            searchText: homeEventSearchText(event),
            node: (
              <Reveal delay={Math.min(i, 5) * 70}>
                <EventCard event={event} dict={dict} lang={lang} venueMaps={venueMaps} publishHref={publishHref(event.id)} showClientLabel={business} />
              </Reveal>
            ),
          }))}
          templates={null}
          halls={null}
        />
      )}
      </div>

      {business && (
        <section aria-label={dict.homeBusinessNavLabel} className="mt-10">
          <h2 className="chrome-title text-2xl">{dict.homeBusinessNavLabel}</h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed chrome-ink-2">{dict.organizerBandWhat}</p>
          <Reveal><HomeBusiness
            dict={dict}
            lang={lang}
            events={[...home.upcoming, ...home.past]}
            teamEnabled={teamWorkspacesEnabled()}
          /></Reveal>
        </section>
      )}

      {/* Rooms below occasions (Places & people anchors):
          saved templates + halls, business only for halls. */}
      <HomeTemplatesSlot templates={templates} dict={dict} lang={lang} venueMaps={venueMaps} personal={!business} />
      {business && <HomeHalls dict={dict} lang={lang} halls={halls} />}

      {/* Below the events: profile, ribbon, operator. The assistant
          no longer sits here as two generic cards — the smart strip
          under "Needs you" is its one surface in the work. */}
      <Reveal><HomeProfile profile={profile} dict={dict} lang={lang} personal={!business} /></Reveal>
      <Reveal><EditionRibbon dict={dict} /></Reveal>
      {isOperator && (
        <p className="mt-4 text-sm">
          <Link href="/operator" className="quiet-link inline-flex min-h-11 items-center font-semibold">Operator</Link>
        </p>
      )}

      {/* Everything available, nothing forced: one quiet door to
          the other variant. A planner with no client label yet
          opens the organizer tools here (and labelling an event
          there makes the derivation itself read business); a
          business account can step back to the calm view. */}
      <p className="mt-10 text-sm leading-relaxed chrome-ink-2">
        {business ? dict.homePersonalDoorWhat : dict.homeOrganizerDoorWhat}{" "}
        <Link
          href={business ? "/home?view=personal" : "/home?view=business"}
          className="font-semibold underline underline-offset-4"
        >
          {business ? dict.homePersonalDoorAction : dict.homeOrganizerDoorAction}
        </Link>
      </p>

      {/* Slice 6: legacy host-link migration into the account. */}
      <ClaimLegacyEvent dict={dict} />
    </>
  );
}

/**
 * My templates room (Shape S5): the account's saved templates
 * below occasions — the ready-made catalogue left home for
 * Create (starting designs). Saved templates show for every
 * persona; with none saved a couple sees no ghost shell, while
 * the business room keeps its honest teaching empty state.
 */
function HomeTemplatesSlot({
  templates,
  dict,
  lang,
  venueMaps,
  personal = false,
}: {
  templates: Awaited<ReturnType<typeof getHomeTemplates>>;
  dict: ReturnType<typeof getDict>;
  lang: ReturnType<typeof parseLang>;
  venueMaps: Record<string, HomeVenueMap>;
  personal?: boolean;
}) {
  if (templates.length > 0) {
    return (
      <div id="home-templates" className="home-anchor scroll-mt-8">
        <HomeTemplates templates={templates} dict={dict} lang={lang} venueMaps={venueMaps} />
      </div>
    );
  }
  if (personal) return null;
  return (
    <section
      id="home-templates"
      className="chrome-card home-anchor mt-10 scroll-mt-8 p-5"
      aria-label={dict.homeTemplatesTitle}
    >
      <h2 className="chrome-title text-2xl">{dict.homeTemplatesTitle}</h2>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
        {dict.homeTemplatesEmpty}
      </p>
    </section>
  );
}
