import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { teamWorkspacesEnabled } from "@/lib/shared/team-mode";
import HostHeader from "@/components/HostHeader";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import WorkGround from "@/components/organizer/WorkGround";
import TeamPanel from "./TeamPanel";
import cmd from "@/components/organizer/command-center.module.css";
import { signInHref } from "@/lib/shared/self-serve-journey";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const dict = getDict(parseLang(cookieStore.get(LANG_COOKIE)?.value));
  return { title: `${dict.teamTitle} — ${dict.brand}` };
}

/**
 * Team workspaces (premium slice 3). Flag OFF = the page does not
 * exist (404), exactly today's product. Flag on: signed-in hosts
 * manage their teams; an invite link (?invite=) lands here and
 * joins only on an explicit tap — nothing is sent automatically,
 * and guests/door never see this surface.
 */
export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  if (!teamWorkspacesEnabled()) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  const { invite } = await searchParams;
  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><WorkGround><main className={`rise mx-auto max-w-5xl px-4 ai-icon-safe-area pt-8 ${cmd.root}`}>
      <HostHeader eyebrow={dict.brand} title={dict.teamTitle} subline={dict.teamWhat} spineVariant="business" />
      {!session ? (
        <p className="mt-8 text-sm leading-relaxed chrome-ink-2">
          {dict.teamSignIn}{" "}
          <Link href={signInHref(invite ? `/team?invite=${encodeURIComponent(invite)}` : "/team")} className="inline-flex min-h-11 items-center font-semibold underline">{dict.homeTitle}</Link>
        </p>
      ) : (
        <TeamPanel dict={dict} inviteToken={invite ?? null} />
      )}
    </main></WorkGround></OrganizerShell>
  );
}
