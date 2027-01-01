import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import {
  getOperatorOverview, isOperatorAccount, listOperatorActivationRequests,
  listOperatorAudit, listOperatorLedger, listSupportGrants,
  recordOperatorView, buildAttentionQueue, type OperatorOverview,
} from "@/features/access";
import { listOperatorErasureQueue } from "@/features/account-data";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import HostHeader from "@/components/HostHeader";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import WorkGround from "@/components/organizer/WorkGround";
import OperatorClient from "./OperatorClient";
import OperatorErasureSupport from "./OperatorErasureSupport";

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
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><WorkGround><main className="room-interior mx-auto max-w-5xl px-4 ai-icon-safe-area pt-8 pb-16">
      <HostHeader
        eyebrow={dict.brand}
        title={dict.operatorTitle}
        subline={dict.operatorSubtitle}
      />
      {!session ? (
        <section className="mt-8 rounded-2xl border p-5" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
          <p className="text-base">{dict.operatorSignedOut}</p>
          <Link href="/home" className="btn-primary mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold">
            {dict.homeTitle}
          </Link>
        </section>
      ) : !operator ? (
        <section className="mt-8 rounded-2xl border p-5" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
          <p className="text-base">{dict.operatorNotOperator}</p>
        </section>
      ) : (
        <OperatorSurface accountId={session.account.id} dict={dict} />
      )}
    </main></WorkGround></OrganizerShell>
  );
}

async function OperatorSurface({ accountId, dict }: {
  accountId: string; dict: ReturnType<typeof getDict>;
}) {
  const [passes, entries, requests, overview, erasureQueue, supportGrants] =
    await Promise.all([
    listOperatorLedger({}),
    listOperatorAudit(50),
    // Slice 6 queue; flag off keeps the operator page unchanged
    // (and never reads tables a pre-027 database may not have).
    accessFunnelEnabled() ? listOperatorActivationRequests() : Promise.resolve([]),
    getOperatorOverview(),
    // Market-gaps2 slice B: erasure queue + support grants.
    listOperatorErasureQueue(),
    listSupportGrants(accountId),
  ]);
  await recordOperatorView(accountId, "operator_ledger_viewed", {
    source: null, status: null, count: passes.length, via: "page",
  });
  return (
    <>
      <OverviewSection overview={overview} dict={dict} funnelEnabled={accessFunnelEnabled()} />
      {/* Rebuild38: attention, then the people queues (erasure,
          support), then the grant/ledger tools folded last. */}
      <OperatorErasureSupport initialQueue={erasureQueue} initialGrants={supportGrants} />
      <OperatorClient initialPasses={passes} initialEntries={entries} initialRequests={requests} funnelEnabled={accessFunnelEnabled()} />
    </>
  );
}

/** Aggregate counts only (market-readiness slice A): the same
 *  privacy contract as the ledger — no guest data exists here. */
function OverviewSection({ overview: o, dict, funnelEnabled }: {
  overview: OperatorOverview; dict: ReturnType<typeof getDict>;
  funnelEnabled: boolean;
}) {
  const mb = (o.storage.totalBytes / (1024 * 1024)).toFixed(1);
  const attention = buildAttentionQueue(o, {
    activation: dict.operatorOverviewAwaitingActivation,
    erasure: dict.operatorAttentionErasure,
    automation: dict.operatorAttentionAutomation,
    webhooks: dict.operatorAttentionWebhooks,
    support: dict.operatorAttentionSupport,
    storageOverCap: dict.operatorStorageOverCap,
    storageWarn: dict.operatorStorageAlertWarn,
    storageCritical: dict.operatorStorageAlertCritical,
  }, funnelEnabled);
  const stats: [string, string][] = [
    [dict.operatorOverviewAccounts, String(o.accounts.total)],
    [dict.operatorOverviewVerified, String(o.accounts.emailVerified)],
    [dict.operatorOverviewEvents, String(o.events.total)],
    [dict.operatorOverviewPublished, String(o.events.published)],
    [dict.operatorOverviewDrafts, String(o.events.drafts)],
    [dict.operatorOverviewUnowned, String(o.events.unownedLegacy)],
    [dict.operatorOverviewGuests, String(o.guests.total)],
    [dict.operatorOverviewConfirmed, String(o.guests.confirmed)],
    [dict.operatorOverviewCheckedIn, String(o.guests.checkedIn)],
    [dict.operatorOverviewPasses, String(o.entitlements.passesTotal)],
    [dict.operatorOverviewAwaitingActivation, String(o.entitlements.activationAwaiting)],
    [dict.operatorOverviewAi30, String(o.usage.aiRequests30d)],
    [dict.operatorOverviewStorage, `${mb} MB`],
    [dict.operatorStorageOverCap, String(o.storage.quota.accountsOverCap)],
    [dict.operatorOverviewWorkspaces, String(o.team.workspaces)],
    [dict.operatorOverviewSessions, String(o.security.activeSessions)],
  ];
  return (
    <section className="mt-8 rounded-2xl border p-5" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
      aria-label={dict.operatorOverviewTitle}>
      <h2 data-work-verdict className="chrome-title">{dict.operatorAttentionTitle}{attention.length > 0 ? ` · ${attention.length}` : ""}</h2>
      {attention.length === 0 ? (
        <p className="mt-3 text-sm chrome-ink-2">{dict.operatorAttentionEmpty}</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {attention.map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
              {...(item.key === "storageAlert" ? { role: "alert" } : {})}>
              {item.href ? (
                <a href={item.href} className="inline-flex min-h-11 items-center text-sm font-semibold underline">
                  {item.label}
                </a>
              ) : (
                <span className="text-sm font-semibold">{item.label}</span>
              )}
              <strong className="text-xl" dir="ltr">{item.count ?? item.detail}</strong>
            </li>
          ))}
        </ul>
      )}
      {/* Counts are reference, not the job: needs-you above is
          the screen; funnel + 16 counters fold into one row so
          the operator is not met by a wall of equal numbers. */}
      <details className="mt-6">
        <summary className="flex min-h-11 cursor-pointer list-none items-center text-base font-bold [&::-webkit-details-marker]:hidden">
          {dict.operatorOverviewTitle}
          <span aria-hidden="true" className="ms-2">⌄</span>
        </summary>
      <h2 className="mt-4 chrome-title text-xl">{dict.operatorFunnelTitle}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {([
          [dict.operatorFunnelSignups, o.funnel30d.signups],
          [dict.operatorFunnelCreators, o.funnel30d.creators],
          [dict.operatorFunnelCreated, o.funnel30d.occasionsCreated],
          [dict.operatorFunnelPublished, o.funnel30d.published],
          [dict.operatorFunnelPaid, o.funnel30d.paidPasses],
        ] as [string, number][]).map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm chrome-ink-2">{label}</dt>
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm chrome-ink-2">{label}</dt>
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      </details>
    </section>
  );
}
