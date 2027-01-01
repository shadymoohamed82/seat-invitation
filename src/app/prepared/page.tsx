import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { agentToolsEnabled } from "@/lib/agent-registry";
import { automationEnabled } from "@/lib/automation/automation-service";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import HostHeader from "@/components/HostHeader";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import WorkGround from "@/components/organizer/WorkGround";
import { SeatMascot } from "@/components/mascot";
import { signInHref } from "@/lib/shared/self-serve-journey";
import { PREPARED_COPY } from "./prepared-copy";
import PreparedRoom from "./PreparedRoom";
import { ContextualHint } from "@/components/help";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${PREPARED_COPY[lang].title} — ${dict.brand}`,
    description: PREPARED_COPY[lang].heroWhat,
    robots: { index: false, follow: false },
  };
}

/**
 * Prepared for you (shape S6) — the one room where agent
 * proposals and automation reminders live together: Waiting for
 * you / Watching / Done. The little teddy hosts, unnamed and
 * draggable as everywhere; he proposes exact changes and never
 * sends, publishes or deletes. Webhooks moved to Settings ->
 * Integrations. Legacy /agent and /automation redirect here.
 * Gates honest: the room exists while either system is on (each
 * zone section only for its own system, no ghosts), signed out
 * shows only what the room is, tenant is the session account,
 * and guests/door never see this surface.
 */
export default async function PreparedPage() {
  const agentOn = agentToolsEnabled();
  const automationOn = automationEnabled();
  if (!agentOn && !automationOn) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = PREPARED_COPY[lang];
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value);
  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><WorkGround><main className="room-interior rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8 pb-16">
      <HostHeader
        eyebrow={dict.brand}
        title={copy.title}
        subline={copy.heroWhat}
      />
      <div className="mt-6 flex items-start gap-4">
        <SeatMascot state="welcome" size={72} />
        <p className="text-sm leading-relaxed chrome-ink-2">
          {copy.promise}
        </p>
      </div>
      {!session ? (
        <p className="mt-8 text-sm leading-relaxed chrome-ink-2">
          {copy.signIn}{" "}
          <Link
            href={signInHref("/prepared")}
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            {copy.signInAction}
          </Link>
        </p>
      ) : (
        <>
          <ContextualHint surface="prepared" />
          <PreparedRoom
            dict={dict} lang={lang}
            agentOn={agentOn} automationOn={automationOn}
          />
        </>
      )}
    </main></WorkGround></OrganizerShell>
  );
}
