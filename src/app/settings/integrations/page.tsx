import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { automationEnabled } from "@/lib/automation/automation-service";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import HostHeader from "@/components/HostHeader";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import WorkGround from "@/components/organizer/WorkGround";
import { signInHref } from "@/lib/shared/self-serve-journey";
import { PREPARED_COPY } from "@/app/prepared/prepared-copy";
import IntegrationsClient from "./IntegrationsClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${PREPARED_COPY[lang].settingsTitle} — ${dict.brand}`,
    robots: { index: false, follow: false },
  };
}

/**
 * Settings -> Integrations (shape S6): webhooks are a developer
 * corner, not a roommate of the organizer's reminders. Same
 * gates as before the move: automation explicitly off = this
 * page does not exist; signed out sees only what it is; tenant
 * is the session account; guests/door never see this.
 */
export default async function IntegrationsPage() {
  if (!automationEnabled()) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = PREPARED_COPY[lang];
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value);
  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><WorkGround><main className="room-interior rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8 pb-16">
      <HostHeader
        eyebrow={copy.developerCorner}
        title={copy.settingsTitle}
        subline={copy.settingsWhat}
      />
      {!session ? (
        <p className="mt-8 text-sm leading-relaxed chrome-ink-2">
          {copy.signIn}{" "}
          <Link
            href={signInHref("/settings/integrations")}
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            {copy.signInAction}
          </Link>
        </p>
      ) : (
        <IntegrationsClient dict={dict} lang={lang} />
      )}
    </main></WorkGround></OrganizerShell>
  );
}
