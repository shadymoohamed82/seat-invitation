/**
 * Shape S5 — Today model (pure, no React, no I/O).
 *
 * Today answers three questions in order: whose night is next
 * (tonight/next occasion — the one distinct element), what needs
 * you (people counts reconciled: approvals + non-responders; a
 * deadline is a date, never people), and what is prepared and
 * waiting for your decision (reminders/approvals — read-only
 * counts; nothing here sends, approves, or sweeps).
 *
 * One next step, ranked by consequence: guest approvals waiting >
 * prepared decisions > non-responders > numbers deadline > open
 * the next occasion > create the first one. The hero renders
 * exactly this step in gold; everything else steps back.
 *
 * Prepared absent-when-zero: zero, disabled, or unknown (null)
 * all render nothing — an unknown count is never shown as zero,
 * and a zero is never a ghost strip nagging for work that does
 * not exist (persona-true: nothing forced, no ghost UI).
 *
 * Copy is local (dictionaries at their cap, the spine precedent);
 * purity pinned by tests/shape-s5-today.test.ts.
 */
import type { Lang } from "@/lib/i18n-core";
import type { HomeEvent, HomeNeed } from "./organizer-home";

export interface PreparedCounts {
  /** Automation runs waiting for exact human approval. */
  waitingApproval: number;
  /** Open prepared inbox items (drafts/tasks for the organizer). */
  openInbox: number;
  /** Assistant proposals waiting for the organizer's decision. */
  agentApprovals: number;
}

export type TodayStepKind =
  | "approvals" | "prepared" | "nonResponders"
  | "deadline" | "open-next" | "create";

export interface TodayModel {
  /** Tonight first, else soonest upcoming, else null (empty account). */
  next: HomeEvent | null;
  step: { kind: TodayStepKind; need: HomeNeed | null };
  /** People waiting on the organizer (deadline excluded). */
  needsPeople: number;
  needsItems: number;
  /** Prepared-and-waiting total, or null when absent (zero/unknown). */
  preparedWaiting: number | null;
}

export function deriveToday(input: {
  upcoming: readonly HomeEvent[];
  needs: readonly HomeNeed[];
  prepared: PreparedCounts | null;
}): TodayModel {
  const next =
    input.upcoming.find((e) => e.state === "tonight") ??
    input.upcoming[0] ??
    null;
  const preparedTotal = input.prepared
    ? input.prepared.waitingApproval +
      input.prepared.openInbox +
      input.prepared.agentApprovals
    : 0;
  const preparedWaiting = preparedTotal > 0 ? preparedTotal : null;
  const first = (kind: HomeNeed["kind"]) =>
    input.needs.find((n) => n.kind === kind) ?? null;

  const approvals = first("approvals");
  const nonResponders = first("nonResponders");
  const deadline = first("deadline");
  const step: TodayModel["step"] = approvals
    ? { kind: "approvals", need: approvals }
    : preparedWaiting !== null
      ? { kind: "prepared", need: null }
      : nonResponders
        ? { kind: "nonResponders", need: nonResponders }
        : deadline
          ? { kind: "deadline", need: deadline }
          : next
            ? { kind: "open-next", need: null }
            : { kind: "create", need: null };

  return {
    next,
    step,
    needsPeople: input.needs.reduce(
      (sum, n) => sum + (n.kind === "deadline" ? 0 : (n.count ?? 0)),
      0,
    ),
    needsItems: input.needs.length,
    preparedWaiting,
  };
}

export const TODAY_COPY: Record<Lang, Record<string, string>> = {
  en: {
    title: "Today",
    tonight: "Tonight",
    nextUp: "Next up",
    confirmedOf: "{confirmed} of {invited} people confirmed",
    needsSummary: "{count} people need you",
    needsSummaryOne: "1 person needs you",
    preparedWaiting: "{count} prepared and waiting for your decision",
    preparedWaitingOne: "1 thing prepared and waiting for your decision",
    preparedWhat: "Reminders and drafts the platform prepared. Nothing is sent for you.",
    reviewPrepared: "Review what is waiting",
    stepApprovals: "Decide who is confirmed",
    stepNonResponders: "See who has not replied",
    stepDeadline: "Check the numbers deadline",
    stepOpenNext: "Open this occasion",
    stepCreate: "Create your first occasion",
    emptyTitle: "Your first occasion starts here",
    emptyWhat: "Pick a design, add your names, and share one link. Everything else is your choice.",
    allClear: "Nothing needs you. The next occasion is ready when you are.",
  },
  ar: {
    title: "اليوم",
    tonight: "الليلة",
    nextUp: "اللي جاي",
    confirmedOf: "{confirmed} من {invited} شخص أكّدوا الحضور",
    needsSummary: "{count} شخص محتاجينك",
    needsSummaryOne: "شخص واحد محتاجك",
    preparedWaiting: "{count} حاجة جاهزة ومستنية قرارك",
    preparedWaitingOne: "حاجة واحدة جاهزة ومستنية قرارك",
    preparedWhat: "تذكيرات ومسودات المنصة جهزتها. مفيش حاجة بتتبعت بدالك.",
    reviewPrepared: "راجع اللي مستنيك",
    stepApprovals: "قرر مين اتأكد حضوره",
    stepNonResponders: "شوف مين لسه ماردش",
    stepDeadline: "راجع ميعاد الأرقام النهائية",
    stepOpenNext: "افتح المناسبة دي",
    stepCreate: "اعمل أول مناسبة ليك",
    emptyTitle: "أول مناسبة ليك تبدأ من هنا",
    emptyWhat: "اختار تصميم، حط أسماءكم، وشارك رابط واحد. الباقي كله اختيارك.",
    allClear: "مفيش حاجة محتاجاك. المناسبة اللي جاية جاهزة لما تبقى جاهز.",
  },
};
