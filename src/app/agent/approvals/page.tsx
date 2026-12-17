import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { agentToolsEnabled } from "@/lib/agent-registry";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import HostHeader from "@/components/HostHeader";
import OrganizerAgentPanels from "./OrganizerAgentPanels";
import { signInHref } from "@/lib/shared/self-serve-journey";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const dict = getDict(parseLang(cookieStore.get(LANG_COOKIE)?.value));
  return { title: `${dict.agentApprovalsTitle} — ${dict.brand}` };
}

/**
 * Agent approvals (AGENT_TOOLS off by default). Flag off = the
 * page does not exist (404), exactly today's product. Flag on:
 * the signed-in account owner reviews changes their assistant
 * prepared and approves or rejects each exact change — nothing
 * runs before that decision, and guests never see this surface.
 */
export default async function AgentApprovalsPage() {
  if (!agentToolsEnabled()) notFound();
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value);
  return (
    <main className="rise mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
      <HostHeader
        eyebrow={dict.brand}
        title={dict.agentApprovalsTitle}
        subline={dict.agentApprovalsWhat}
      />
      {!session ? (
        <p className="mt-8 text-sm leading-relaxed chrome-ink-2">
          {dict.agentApprovalsSignIn}{" "}
          <Link
            href={signInHref("/agent/approvals")}
            className="font-semibold underline"
          >
            {dict.homeTitle}
          </Link>
        </p>
      ) : (
        <OrganizerAgentPanels dict={dict} lang={lang} />
      )}
    </main>
  );
}
