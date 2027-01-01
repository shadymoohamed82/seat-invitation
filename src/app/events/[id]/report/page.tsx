import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { resolveReportAccess } from "@/lib/report-access";
import { DEMO_EVENT_ID, eventStats, getEvent } from "@/features/events";
import { countsReport } from "@/lib/shared/persona-front-door";
import HostHeader from "@/components/HostHeader";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import ReportPrintButton from "./ReportPrintButton";
import { BackLink } from "@/components/shared/back-link";
import { CalmExit } from "@/app/_frame/CalmExit";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.reportTitle} — ${dict.brand}` };
}

/**
 * Counts-only management report (Wave 3 Slice 4, wedding-host
 * Idea 4): one page finance/management can read — invited,
 * confirmed, declined, awaiting, checked in, meals — from
 * eventStats, the dashboard's own counting source, through the
 * countsReport serializer. No guest names, phones or entry
 * codes exist in the payload by construction (test-pinned).
 *
 * Access: anyone who may view the event, through the unified
 * caller (resolveReportAccess) — owning account, host secret or
 * cookie, deputy, and every team role including viewer (counts
 * only is the product call: a viewer reads the numbers, never a
 * guest field). The demo report is open like the demo itself.
 * Everyone else gets a plain private notice with one next step —
 * counts are never public, and no price/lock copy ever appears
 * here.
 */
export default async function EventReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ host?: string }>;
}) {
  const { id } = await params;
  const { host } = await searchParams;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const event = await getEvent(id);
  const access = event
    ? await resolveReportAccess(id, {
        cookieHeader: cookieStore
          .getAll()
          .map((c) => `${c.name}=${c.value}`)
          .join("; "),
        hostSecret: host ?? null,
      })
    : null;

  if (!event || !access?.allowed) {
    // Check10-A: same private words for unknown and no-access
    // alike (never confirms an event exists), now in the one calm
    // labelled-exit shape every unknown-event door uses.
    return (
      <CalmExit
        eyebrow={dict.brand}
        title={dict.reportNoAccessTitle}
        why={dict.reportNoAccessWhat}
        href="/home"
        action={dict.homeTitle}
      />
    );
  }

  const report = countsReport(await eventStats(id));
  const mealName = (name: string): string => {
    if (lang !== "ar") return name;
    const index = event.mealOptions.indexOf(name);
    return (index >= 0 && event.mealOptionsAr[index]) || name;
  };
  const rows: Array<[string, number]> = [
    [dict.reportInvited, report.invited],
    [dict.reportConfirmed, report.confirmed],
    [dict.reportDeclined, report.declined],
    [dict.reportAwaiting, report.awaiting],
    [dict.reportCheckedIn, report.checkedIn],
    [dict.reportPendingApproval, report.pendingApproval],
  ];

  return (
    <OrganizerShell footerBrand={dict.brand} footerTagline={dict.tagline}><main className="rise mx-auto max-w-3xl px-4 pb-16 pt-8">
      <BackLink href={`/events/${id}`} label={dict.reportBackToEvent} />
      <HostHeader
        eyebrow={dict.brand}
        title={dict.reportTitle}
        subline={dict.reportWhat}
        parent={{ href: `/events/${id}`, label: event.name }}
      />
      {id === DEMO_EVENT_ID && (
        <p className="mt-6 text-sm chrome-ink-2" role="note">
          {dict.demoSampleCountsNote.replace("{count}", String(report.invited))}
        </p>
      )}
      <p className="mt-6 chrome-title text-2xl">
        <bdi>{event.name}</bdi>
      </p>
      {access.teamRole && (
        <p className="mt-2">
          <span
            className="inline-block rounded-full border px-3 py-1 text-xs font-bold tracking-wide"
            style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
          >
            {access.teamRole === "owner"
              ? dict.teamRoleOwner
              : access.teamRole === "admin"
                ? dict.teamRoleAdmin
                : access.teamRole === "member"
                  ? dict.teamRoleMember
                  : dict.teamRoleViewer}
          </span>
        </p>
      )}

      <section
        className="mt-4 rounded-3xl border p-5 shadow-sm"
        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
        aria-label={dict.reportTitle}
      >
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="chrome-ink-2 text-xs font-bold uppercase tracking-wide">
                {label}
              </dt>
              <dd className="mt-1 text-4xl font-bold" style={{ color: "var(--vivid-deep)" }}>
                {value}
              </dd>
            </div>
          ))}
          <div>
            <dt className="chrome-ink-2 text-xs font-bold uppercase tracking-wide">
              {dict.reportAttendance}
            </dt>
            <dd className="mt-1 text-4xl font-bold" style={{ color: "var(--vivid-deep)" }}>
              {report.attendancePct}%
            </dd>
          </div>
        </dl>

        <h2 className="mt-6 chrome-title text-xl">
          {dict.reportMeals}
        </h2>
        {Object.keys(report.meals).length === 0 ? (
          <p className="chrome-ink-2 mt-1 text-sm">{dict.reportNoMeals}</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {Object.entries(report.meals).map(([name, count]) => (
              <li key={name} className="flex justify-between gap-4">
                <span>
                  <bdi>{mealName(name)}</bdi>
                </span>
                <span className="font-bold">{count}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <ReportPrintButton label={dict.reportPrint} />
        <Link
          href={`/events/${id}`}
          className="btn-secondary rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
        >
          {dict.reportBackToEvent}
        </Link>
      </div>
    </main></OrganizerShell>
  );
}
