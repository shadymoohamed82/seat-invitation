import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang, venueName } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { getOrganizerProfile } from "@/features/organizer";
import { listBuiltInVenues } from "@/features/seating";
import HostHeader from "@/components/HostHeader";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import WorkGround from "@/components/organizer/WorkGround";
import HomeSignInForm from "../HomeSignInForm";
import { authBetterEnabled } from "@/lib/shared/auth-better-mode";
import SignedInProfile from "./SignedInProfile";
import { BackLink } from "@/components/shared/back-link";
import cmd from "@/components/organizer/command-center.module.css";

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
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><WorkGround><main className={`room-interior rise mx-auto max-w-5xl px-4 pb-16 pt-8 ${cmd.root}`}>
      <HostHeader
        eyebrow={dict.brand}
        title={dict.profilePageTitle}
        subline={dict.profilePageWhat}
      />

      {!session ? (
        <>
          <HomeSignInForm socialSignInEnabled={authBetterEnabled()} />
          <div className="mt-8">
            <BackLink href="/home" label={dict.profileBackHome} />
          </div>
        </>
      ) : (
        <SignedInProfileSection accountId={session.account.id} />
      )}
    </main></WorkGround></OrganizerShell>
  );
}

async function SignedInProfileSection({ accountId }: { accountId: string }) {
  const profile = await getOrganizerProfile(accountId);
  const venues = (await listBuiltInVenues()).map((v) => ({
    id: v.id,
    nameEn: venueName(v, "en"),
    nameAr: venueName(v, "ar"),
  }));

  // Step 4: the dirty guard lives in the client shell (the back
  // link needs the editor's dirty state); this server section only
  // fetches the data and hands it over.
  return <SignedInProfile initial={profile} venues={venues} />;
}
