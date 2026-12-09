import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { DEMO_EVENT_ID } from "@/lib/demo";
import {
  formatHomeNeed,
  getHomeTemplates,
  getOrganizerHome,
  type HomeNeed,
} from "@/lib/organizer-home";
import { getOrganizerProfile } from "@/lib/organizer-profiles";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import EventCard from "./EventCard";
import HomeNeedsYou from "./HomeNeedsYou";
import HomeProfile from "./HomeProfile";
import HomeSignInForm from "./HomeSignInForm";
import HomeTemplates from "./HomeTemplates";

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
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.brand}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold leading-tight">
            {session ? dict.homeTitle : dict.homeSignedOutTitle}
          </h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed opacity-70">
            {session ? dict.homeIntro : dict.homeSignedOutWhat}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {!session ? (
        <>
          <HomeSignInForm />
          <div className="mt-8 flex flex-wrap gap-3">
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
              {dict.accountSignIn}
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

      {home.upcoming.length === 0 && home.past.length === 0 ? (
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
      ) : (
        <>
          <section className="mt-8" aria-label={dict.homeUpcoming}>
            <h2 className="font-serif text-2xl font-semibold">
              {dict.homeUpcoming}
            </h2>
            {home.upcoming.length === 0 ? (
              <p className="mt-2 text-sm opacity-70">
                {dict.homeNoUpcoming}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {home.upcoming.map((event) => (
                  <EventCard key={event.id} event={event} dict={dict} lang={lang} />
                ))}
              </div>
            )}
          </section>

          {/* Past events are the reuse source, not second-class
              records — a heading, never a collapsed disclosure. */}
          {home.past.length > 0 && (
            <section className="mt-10" aria-label={dict.homePast}>
              <h2 className="font-serif text-2xl font-semibold">
                {dict.homePast}
              </h2>
              <div className="mt-4 space-y-4">
                {home.past.map((event) => (
                  <EventCard key={event.id} event={event} dict={dict} lang={lang} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <HomeTemplates templates={templates} dict={dict} lang={lang} />
    </>
  );
}
