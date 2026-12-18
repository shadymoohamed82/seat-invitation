import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { automationEnabled } from "@/lib/automation/automation-service";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import HostHeader from "@/components/HostHeader";
import AutomationClient from "./AutomationClient";
import { signInHref } from "@/lib/shared/self-serve-journey";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const dict = getDict(parseLang(cookieStore.get(LANG_COOKIE)?.value));
  return { title: `${dict.automationTitle} — ${dict.brand}` };
}

/**
 * Automation reminders (S5; AGENT_AUTOMATION on by default,
 * explicit off = this page does not exist). The signed-in
 * organizer watches for moments and gets reminders/drafts
 * prepared; nothing is ever sent to guests, sensitive moments
 * wait for exact approval, and guests/door never see this.
 */
export default async function AutomationPage() {
  if (!automationEnabled()) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value);
  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8 pb-16">
      <HostHeader
        eyebrow={dict.brand}
        title={dict.automationTitle}
        subline={dict.automationWhat}
      />
      {!session ? (
        <p className="mt-8 text-sm leading-relaxed chrome-ink-2">
          {dict.automationSignIn}{" "}
          <Link
            href={signInHref("/automation")}
            className="font-semibold underline"
          >
            {dict.homeTitle}
          </Link>
        </p>
      ) : (
        <AutomationClient dict={dict} lang={lang} />
      )}
    </main>
  );
}
