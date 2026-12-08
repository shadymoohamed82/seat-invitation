import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { getOrganizerProfile } from "@/lib/organizer-profiles";
import { listBuiltInVenues } from "@/lib/venues";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import HomeSignInForm from "../HomeSignInForm";
import ProfileEditor from "./ProfileEditor";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.profilePageTitle} — ${dict.brand}` };
}

/**
 * Organizer profile editor page (Phase 4, O4).
 *
 * The full CRUD form lives here, not as a section on /home: names
 * in two scripts, logo, contact, colour, defaults, show switch and
 * the live preview are far too large for the events list page.
 * /home carries the compact summary card and links here.
 *
 * Signed-in only: a visitor without a session gets the sign-in /
 * create-account path (the same HomeSignInForm as /home) plus the
 * way back — never a dead end, never a list. The demo has no
 * organizer, so nothing here can ever show or edit a real
 * organizer's identity on it; the page reads the signed-in
 * account's own row only.
 *
 * The default-hall picker offers the built-in halls only — the
 * same list the new-event form offers (listBuiltInVenues). A
 * custom hall is reachable only via Duplicate, and a default the
 * creation flow cannot render would be a lie.
 */
export default async function OrganizerProfilePage() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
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
            {dict.profilePageTitle}
          </h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed opacity-70">
            {dict.profilePageWhat}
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
          <div className="mt-8">
            <Link
              href="/home"
              className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
              style={{ borderColor: "#C9A22788" }}
            >
              {dict.profileBackHome}
            </Link>
          </div>
        </>
      ) : (
        <SignedInProfile accountId={session.account.id} />
      )}
    </main>
  );
}

async function SignedInProfile({ accountId }: { accountId: string }) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const profile = await getOrganizerProfile(accountId);
  const venues = (await listBuiltInVenues()).map((v) => ({
    id: v.id,
    nameEn: venueName(v, "en"),
    nameAr: venueName(v, "ar"),
  }));

  return (
    <div className="mt-8">
      <div className="mb-8">
        <Link
          href="/home"
          className="inline-block rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "#C9A22788" }}
        >
          {dict.profileBackHome}
        </Link>
      </div>
      <ProfileEditor initial={profile} venues={venues} />
    </div>
  );
}
