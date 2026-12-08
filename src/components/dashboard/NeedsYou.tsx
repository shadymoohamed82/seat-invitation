"use client";

/**
 * Dashboard "Needs you" strip (v2.6 UI, P1-6).
 *
 * A host opening the dashboard a week before the dinner sees the
 * next action in one glance, in either language — each item is a
 * link to its section, never a dead count. When nothing needs the
 * host, the strip says so instead of vanishing (a vanished strip
 * reads as a broken strip).
 */
import { useLang } from "@/components/LanguageProvider";
import { formatEventDate, formatNeedsCount } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";

export default function NeedsYou({
  pendingApproval,
  nonResponders,
  numbersDeadline,
  vipUnseated,
  accessRequests,
  seatRequests,
  theme,
  /** Phase 3 (M5): whether the event has meals / seating. The
      numbers deadline gates meal numbers and seat-request
      disposition — vacuous with neither, so its item hides then;
      with seating but no meals it links to the queue, not #meals
      (which no longer exists). VIP and seat-request items are
      seating-only. Both default true so existing renderers (and
      their tests) keep the seated behaviour. */
  hasMeals = true,
  hasSeating = true,
}: {
  pendingApproval: number;
  nonResponders: number;
  numbersDeadline: string | null;
  vipUnseated: number;
  accessRequests: number;
  /** v2.8 Wave 2: seat-pick requests waiting in the approval queue. */
  seatRequests?: number;
  theme: VenueTheme;
  hasMeals?: boolean;
  hasSeating?: boolean;
}) {
  const { dict, lang } = useLang();
  const items: { label: string; href: string }[] = [];
  if (pendingApproval > 0)
    items.push({
      label: formatNeedsCount(pendingApproval, dict.needsApprovalsOne, dict.needsApprovals),
      href: "#non-responders",
    });
  // v2.8 Wave 2 (§c.2): the queue count shows until it is empty or
  // the numbers deadline passes (after it, pending requests are
  // auto-declined and there is nothing left to review).
  const deadlinePassed = numbersDeadline
    ? !Number.isNaN(new Date(numbersDeadline).getTime()) &&
      new Date(numbersDeadline).getTime() <= Date.now()
    : false;
  if ((seatRequests ?? 0) > 0 && !deadlinePassed && hasSeating)
    items.push({
      label: formatNeedsCount(seatRequests ?? 0, dict.needsSeatRequestsOne, dict.needsSeatRequests),
      href: "#seat-requests",
    });
  if (nonResponders > 0)
    items.push({
      label: formatNeedsCount(nonResponders, dict.needsNonRespondersOne, dict.needsNonResponders),
      href: "#non-responders",
    });
  // Phase 3 (M5): the deadline item only exists while it gates
  // something — meals or seat requests. With neither, the deadline
  // itself is hidden in Settings, so there is nothing to link to.
  // The target follows the section that shows the deadline: #meals
  // while meals exist (MealCounts prints it), the queue otherwise.
  if (numbersDeadline && (hasMeals || hasSeating)) {
    const d = new Date(numbersDeadline);
    // v2.23 (F13): no deadline set is NOT a problem, so it is not a
    // needs-you item — and an unreadable deadline is a data problem,
    // not something the strip should nag about either.
    if (!Number.isNaN(d.getTime())) {
      items.push({
        label: dict.needsDeadline.replace("{date}", formatEventDate(d, lang)),
        href: hasMeals ? "#meals" : "#seat-requests",
      });
    }
  }
  if (vipUnseated > 0 && hasSeating)
    items.push({
      label: formatNeedsCount(vipUnseated, dict.needsVipUnseatedOne, dict.needsVipUnseated),
      href: "#vip",
    });
  if (accessRequests > 0)
    items.push({
      label: formatNeedsCount(accessRequests, dict.needsAccessOne, dict.needsAccess),
      href: "#access-requests",
    });

  return (
    <section
      className="mt-4 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
      aria-label={dict.needsYouTitle}
    >
      <h2 className="font-serif text-xl font-semibold">{dict.needsYouTitle}</h2>
      {items.length === 0 ? (
        <p className="mt-1 text-sm opacity-70">{dict.needsNone}</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {items.map((item) => (
            <li key={item.label}>
              <a href={item.href} className="font-semibold underline">
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
