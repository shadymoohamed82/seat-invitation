import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import {
  isOperatorAccount, listOperatorActivationRequests, listOperatorAudit,
  listOperatorLedger, recordOperatorView,
} from "@/features/access";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import HostHeader from "@/components/HostHeader";
import OperatorClient from "./OperatorClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.operatorTitle} — ${dict.brand}` };
}

/**
 * Operator page (slice 4 + atlas W2-02): Shady alone. The server
 * resolves the session and the is_operator flag before rendering
 * anything; everyone else gets one honest line and a sign-in
 * path — never the ledger, never a hint of its shape. Counts
 * only: no guest data is loaded here by construction.
 */
export default async function OperatorPage() {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  const operator = session ? await isOperatorAccount(session.account.id) : false;

  return (
    <main className="rise mx-auto max-w-5xl px-4 ai-icon-safe-area pt-8 pb-16">
      <HostHeader
        eyebrow={dict.brand}
        title={dict.operatorTitle}
        subline={dict.operatorSubtitle}
      />
      {!session ? (
        <section className="mt-8 rounded-2xl border p-5" style={{ borderColor: "#C9A22744" }}>
          <p className="text-base">{dict.operatorSignedOut}</p>
          <Link href="/home" className="btn-gold mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold">
            {dict.homeTitle}
          </Link>
        </section>
      ) : !operator ? (
        <section className="mt-8 rounded-2xl border p-5" style={{ borderColor: "#C9A22744" }}>
          <p className="text-base">{dict.operatorNotOperator}</p>
        </section>
      ) : (
        <OperatorSurface accountId={session.account.id} />
      )}
    </main>
  );
}

async function OperatorSurface({ accountId }: { accountId: string }) {
  const [passes, entries, requests] = await Promise.all([
    listOperatorLedger({}),
    listOperatorAudit(50),
    // Slice 6 queue; flag off keeps the operator page unchanged
    // (and never reads tables a pre-027 database may not have).
    accessFunnelEnabled() ? listOperatorActivationRequests() : Promise.resolve([]),
  ]);
  await recordOperatorView(accountId, "operator_ledger_viewed", {
    source: null, status: null, count: passes.length, via: "page",
  });
  return <OperatorClient initialPasses={passes} initialEntries={entries} initialRequests={requests} funnelEnabled={accessFunnelEnabled()} />;
}
