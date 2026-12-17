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
import { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
import { listSharedWithMe } from "@/features/team";
import ClaimLegacyEvent from "./ClaimLegacyEvent";
import HomeShared from "./HomeShared";
import SelfServeJourney from "@/components/SelfServeJourney";
import Reveal from "@/components/design/Reveal";
import EditionRibbon from "@/components/design/EditionRibbon";
import HomeBusiness from "./HomeBusiness";
import HomeCommandPalette from "./HomeCommandPalette";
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
import { smartSuggestions, type SmartSignals } from "./smart-strip-view";
import { agentToolsEnabled } from "@/lib/agent-registry";
import { listPendingAgentApprovals } from "@/lib/agent-approvals";
import { readOwnedEventChecks } from "@/lib/agent-checks";
import { calendarDaysUntil } from "@/lib/shared/days-to-go";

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
    emptyStart: "Pick your occasion and start",
    readyWhat:
      "Ready-made invitations you make yours — names, photos, sections. Pick one and it becomes your occasion.",
  },
  ar: {
    demoExplained:
      "النموذج ده عشاء شركة تجريبي — مش مناسبة حقيقية. اتفرج عليه كمنظّم، وأي حاجة تجربها بتتصفّر كل يوم.",
    professionalPreview: "بتنظّم كتير؟ شوف الأدوات اللي جوه حسابك",
    emptyStart: "اختار مناسبتك وابدأ",
    readyWhat:
      "دعوات جاهزة تخليها بتاعتك — الأسماء والصور والأقسام. اختار واحدة وتبقى مناسبتك.",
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
    <main className="rise core-motion mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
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
          <section id="start" className="chrome-card home-anchor mt-6 scroll-mt-8 p-5" aria-label={dict.newEvent}>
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
          {/* Division 3 — how it works, before committing. */}
          <Reveal><SelfServeJourney dict={dict} /></Reveal>
          {/* Division 4 — organizer tools preview: each row IS its
              anchor (#clients #calendar #team #repeat), named,
              with sign-in as the one next step. */}
          {/* UX-A progressive disclosure: professional tools are
              available, not forced on a first-time simple host.
              One collapsed door; anchors inside keep working. */}
          <details data-professional-preview className="chrome-card mt-10 p-5">
            <summary className="cursor-pointer list-none text-sm font-bold [&::-webkit-details-marker]:hidden">
              {UX_A[lang].professionalPreview}
              <span aria-hidden="true" className="ms-2">⌄</span>
            </summary>
          <Reveal><HomeSignedOutAnchors dict={dict} /></Reveal>
          {/* Division 5 — saved things (halls, templates): equal
              cards, each saying plainly they live in the account
              and naming the next step. */}
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            <section id="my-halls" className="chrome-card home-anchor scroll-mt-8 p-5">
              <h2 className="chrome-title text-2xl">{dict.homeHallsTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
                {dict.homeHallsSignedOut}
              </p>
              <a href="#signin" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
                {dict.homeSignInHeading}
              </a>
            </section>
            <section id="home-templates" className="chrome-card home-anchor scroll-mt-8 p-5">
              <h2 className="chrome-title text-2xl">{dict.templatesTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
                {dict.homeTemplatesSignInWhat}
              </p>
              <p className="mt-3 flex flex-wrap gap-x-5 text-sm">
                <a href="#signin" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  {dict.homeTemplatesSignInAction}
                </a>
                <Link href="/templates" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  {dict.doorSeeAllTemplates}
                </Link>
              </p>
            </section>
          </div>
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
  // The smart strip: ONE ranked next-best-action from intelligence
  // that already exists — pending agent proposals, the existing
  // quality + readiness checks for the nearest event, and the
  // needs rows above. Owner-scoped reads only (tenant = session
  // account), nothing created/sent/applied by a page view, and any
  // failure degrades to needs-only rather than breaking home.
  const nearest = home.upcoming[0] ?? null;
  let smartSignals: SmartSignals = {
    pendingProposals: 0,
    pendingEventName: null,
    nearest: nearest
      ? {
          id: nearest.id,
          name: nearest.name,
          daysUntil: calendarDaysUntil(nearest.date),
          invited: nearest.counts?.invited ?? null,
          confirmed: nearest.counts?.confirmed ?? null,
          hasVenue: nearest.venueId !== null,
        }
      : null,
    checks: null,
    needs: home.needs,
  };
  if (agentToolsEnabled()) {
    try {
      const [pending, checks] = await Promise.all([
        listPendingAgentApprovals(accountId),
        nearest
          ? readOwnedEventChecks(accountId, nearest.id)
          : Promise.resolve(null),
      ]);
      const first = pending.find((x) => !x.expired) ?? pending[0];
      smartSignals = {
        ...smartSignals,
        pendingProposals: pending.length,
        pendingEventName:
          first && first.summary.kind !== "unknown"
            ? first.summary.eventName
            : null,
        checks: checks
          ? {
              verdict: checks.readiness.verdict,
              blocks: checks.readiness.summary.blocks,
              warnings: checks.readiness.summary.warnings,
              qualityIssues: checks.quality.issues.length,
              qualityParties: checks.quality.summary.partiesNeedingReview,
            }
          : null,
      };
    } catch {
      // Checks unavailable: the strip still ranks the needs rows.
    }
  }
  const suggestions = smartSuggestions(lang, smartSignals);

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
        title={business ? dict.organizerHomeTitle : dict.homePersonalTitle}
        subline={
          business
            ? dict.organizerHomeWhat
            : persona === "starter"
              ? dict.homeStarterWhat
              : dict.homePersonalWhat
        }
        homeLabel={business ? undefined : dict.homePersonalNav}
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
      {/* Comprehension B divisions, in the order a host thinks:
          1 start (one gold), 2 what needs me now, 3 business
          tools (business variant only, labelled), 4 my events /
          occasions below. Profile, assistant and ribbon are
          demoted under the events — they never interrupt them.
          Persona-true: a couple/family gets the map + needs +
          occasions, no empty business shells. */}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link
          href="/events/new"
          className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-bold tracking-wide"
        >
          {dict.newEvent}
        </Link>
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
            { href: "#home-templates", label: dict.homeReadyTemplatesTitle },
          ]}
        />
      )}

      <Reveal><HomeNeedsYou items={needItems} dict={dict} /></Reveal>
      {suggestions.length > 0 && (
        <SmartStrip lang={lang} suggestions={suggestions} />
      )}

      <HomeShared shared={shared} dict={dict} />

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

      {/* My events / My occasions division: search + Upcoming |
          Finished above the cards, templates and halls between
          the panels (templates above Finished). Cards render on
          the server (fresh counts) as nodes with search text. */}
      <div id="events" className="mt-10 scroll-mt-8">
      <h2 className="chrome-title text-2xl">{business ? dict.homeTitle : dict.homePersonalNav}</h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed chrome-ink-2">{dict.homeIntro}</p>
      {home.upcoming.length === 0 && home.past.length === 0 ? (
        <>
          <section
            className="chrome-card mt-8 p-5"
          >
            <h2 className="chrome-title text-2xl">
              {dict.homeNoEvents}
            </h2>
            <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
              {dict.homeNoEventsWhat}
            </p>
            <p className="mt-4">
              <Link
                href="/templates"
                data-empty-start
                className="chrome-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-3 text-sm font-semibold"
              >
                {UX_A[lang].emptyStart}
              </Link>
            </p>
          </section>
          <HomeTemplatesSlot templates={templates} dict={dict} lang={lang} venueMaps={venueMaps} personal={!business} />
          {business && <HomeHalls dict={dict} lang={lang} halls={halls} />}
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
          templates={
            <HomeTemplatesSlot templates={templates} dict={dict} lang={lang} venueMaps={venueMaps} personal={!business} />
          }
          halls={business ? <HomeHalls dict={dict} lang={lang} halls={halls} /> : null}
        />
      )}
      </div>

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
  personal = false,
}: {
  templates: Awaited<ReturnType<typeof getHomeTemplates>>;
  dict: ReturnType<typeof getDict>;
  lang: ReturnType<typeof parseLang>;
  venueMaps: Record<string, HomeVenueMap>;
  /** Persona-true: with none saved, the couple/family home keeps
   * the ready-templates door and drops the empty My-templates
   * teaching shell. Saved templates show exactly as before. */
  personal?: boolean;
}) {
  // Screen S3 division: Ready templates / My templates / My halls.
  // The ready starters live in the creation picker; this strip is
  // their named door from home, each linking its pre-loaded start.
  const ready = (
    <section
      id="home-templates"
      className="chrome-card home-anchor mt-10 scroll-mt-8 p-5"
      aria-label={dict.homeReadyTemplatesTitle}
    >
      <h2 className="chrome-title text-2xl">
        {dict.homeReadyTemplatesTitle}
      </h2>
      <p data-ready-templates-what className="mt-1 max-w-xl text-sm leading-relaxed chrome-ink-2">
        {UX_A[lang].readyWhat}
      </p>
      <Link
        href="/templates"
        className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
      >
        {dict.doorSeeAllTemplates}
      </Link>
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
  if (personal) return ready;
  return (
    <>
    {ready}
    <section
      className="chrome-card mt-10 p-5"
      aria-label={dict.homeTemplatesTitle}
    >
      <h2 className="chrome-title text-2xl">
        {dict.homeTemplatesTitle}
      </h2>
      <p className="mt-1 text-sm leading-relaxed chrome-ink-2">
        {dict.homeTemplatesEmpty}
      </p>
    </section>
    </>
  );
}
