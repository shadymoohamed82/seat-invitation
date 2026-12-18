import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { agentToolsEnabled } from "@/lib/agent-registry";
import { automationEnabled } from "@/lib/automation/automation-service";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import HostHeader from "@/components/HostHeader";
import { SeatMascot } from "@/components/mascot";
import { signInHref } from "@/lib/shared/self-serve-journey";
import { agentCopy } from "./agent-copy";
import AgentSurface from "./AgentSurface";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${agentCopy[lang].title} — ${dict.brand}`,
    description: agentCopy[lang].heroWhat,
    robots: { index: false, follow: false },
  };
}

/**
 * The organizer's assistant, visible at last (/agent).
 *
 * The agents existed — proposal tools, approvals, analytics,
 * checks — but no page linked to them and only rename could be
 * requested, so to the organizer they did not exist. This is
 * their front door: what the assistant can do, ask for a
 * proposal, decide what is waiting, read the checks.
 *
 * Honest gates, unchanged: the deterministic core is on by
 * default (activation round) and the page 404s while it is
 * explicitly off — no flag flip here, and the model path stays
 * acknowledgement-gated elsewhere. Signed out, the page shows
 * only what the assistant is (catalog copy, no tenant data)
 * and asks for sign-in; every action is owner-only, tenant =
 * session account, and guests/door never see this surface.
 * The little teddy greets, unnamed, as the one distinct
 * element; he never fronts a decision or an error.
 */
export default async function AgentPage() {
  if (!agentToolsEnabled()) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = agentCopy[lang];
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value);
  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
      <HostHeader
        eyebrow={dict.brand}
        title={copy.title}
        subline={copy.heroWhat}
      />
      <div className="mt-6 flex items-start gap-4">
        <SeatMascot state="welcome" size={72} />
        <p className="text-sm leading-relaxed chrome-ink-2">
          {copy.heroNever}
        </p>
      </div>
      {!session ? (
        <p className="mt-8 text-sm leading-relaxed chrome-ink-2">
          {copy.signIn}{" "}
          <Link
            href={signInHref("/agent")}
            className="font-semibold underline"
          >
            {copy.signInAction}
          </Link>
        </p>
      ) : (
        <>
          {automationEnabled() && (
            <Link
              href="/automation"
              className="chrome-card mt-6 block p-5"
            >
              <span className="block text-base font-bold">
                {dict.automationTitle}
              </span>
              <span className="chrome-ink-2 mt-1 block text-sm leading-relaxed">
                {dict.automationWhat}
              </span>
            </Link>
          )}
          <AgentSurface dict={dict} lang={lang} />
        </>
      )}
    </main>
  );
}
