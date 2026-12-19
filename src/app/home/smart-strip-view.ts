/**
 * The smart strip's brain — ONE next-best-action, ranked from
 * intelligence the system already computes (Shady 2026-12-17:
 * "the system is not exploited, no intelligence visible, clutter
 * for nothing"). Pure: signals in, ranked suggestions out. No
 * fetch, no clock, no model, no new computation — the page feeds
 * it the existing pending agent approvals, the existing
 * guests.quality + ops.readiness checks for the nearest event,
 * and the home's own "needs you" rows.
 *
 * Agent-UX oversight patterns applied (study, never copy —
 * recommended-next-action / intent-preview / human-review):
 * every suggestion names the action, WHY it is suggested now
 * (the exact count that triggered it), what will NOT happen
 * (nothing applied, nothing sent), and one tap into the existing
 * flow that owns the decision. The strip shows only the top
 * suggestion; dismissing it reveals the next — choice diet,
 * never a wall of cards (Waheed: one distinct element, one next
 * step; the page's gold stays on "New event", the strip's action
 * is quiet).
 *
 * Ranking is by consequence, not novelty: a prepared proposal
 * waiting for a decision outranks a blocked readiness verdict,
 * which outranks guest-list problems, which outrank routine
 * needs; opportunities (seating/design proposals) come last and
 * only when the event's own data makes them real (a hall with
 * confirmed guests; an event with no guests yet). Persona-true:
 * a confirmation-only wedding is never nudged about seating —
 * no hall in the data, no seating suggestion, no ghost.
 */
import type { Lang } from "@/lib/i18n-core";
import { fillTemplate, formatCount } from "@/app/agent/approvals/agent-panel-view";

export interface SmartNeed {
  kind: "approvals" | "nonResponders" | "deadline";
  eventId: string;
  eventName: string;
  count?: number;
}

export interface SmartSignals {
  /** Prepared agent proposals waiting for the organizer's decision. */
  pendingProposals: number;
  pendingEventName: string | null;
  /** The nearest upcoming event, or null when there is none. */
  nearest: {
    id: string;
    name: string;
    daysUntil: number | null;
    invited: number | null;
    confirmed: number | null;
    hasVenue: boolean;
  } | null;
  /** Existing quality + readiness checks for the nearest event. */
  checks: {
    verdict: "ready" | "attention" | "blocked";
    blocks: number;
    warnings: number;
    qualityIssues: number;
    qualityParties: number;
  } | null;
  needs: SmartNeed[];
}

export type SmartSuggestionKind =
  | "proposal-waiting" | "readiness-blocked" | "guest-quality"
  | "guest-approvals" | "deadline" | "non-responders"
  | "readiness-attention" | "seating-proposal" | "design-proposal"
  | "all-clear";

export interface SmartSuggestion {
  kind: SmartSuggestionKind;
  /** Dismissal signature: kind + event + triggering count, so a
   *  changed count is a new suggestion, not a silenced one. */
  id: string;
  title: string;
  why: string;
  action: string;
  href: string;
}

const COPY = {
  en: {
    stripLabel: "Suggested next step",
    dismiss: "Not now",
    allTools: "All assistant tools",
    proposalTitle: "A proposal is waiting for your decision",
    proposalWhy:
      "{count} prepared for {event}. Nothing is applied until you approve the exact change — you can also reject it.",
    proposalAction: "Review it",
    blockedTitle: "Something blocks {event}",
    blockedWhy:
      "The readiness check found blocking problems ({count}) for your nearest event. See them in plain words before the day gets closer.",
    blockedAction: "See the problems",
    qualityTitle: "Your guest list needs a look",
    qualityWhy:
      "The guest-list check found issues ({count}) touching {parties} parties in {event} — duplicates or missing details that surface at the door if nobody looks now. Nothing is merged or changed for you.",
    qualityAction: "See the issues",
    approvalsTitle: "Guests are waiting for your approval",
    approvalsWhy:
      "Guests waiting: {count}, in {event}. They asked to come and are waiting on you. Approving is your tap, one by one.",
    approvalsAction: "Decide",
    deadlineTitle: "Your numbers deadline is set for {event}",
    deadlineWhy:
      "The venue numbers come from your confirmed guests. Check the meal counts before the deadline so the numbers you give are exact.",
    deadlineAction: "Check the numbers",
    nonRespondersTitle: "Some guests have not replied yet",
    nonRespondersWhy:
      "Guests who have not answered: {count}, in {event}. The list is ready for you to chase them yourself — nothing is sent for you.",
    nonRespondersAction: "See who",
    attentionTitle: "{event} is close, with things to watch",
    attentionWhy:
      "The readiness check found things to watch ({count}) for your nearest event. A quick look now beats a surprise on the day.",
    attentionAction: "Take a look",
    seatingTitle: "A seating plan can be prepared for {event}",
    seatingWhy:
      "{count} guests are confirmed and the hall is set. Your assistant can prepare a seating proposal for you to review — no guest is moved until you approve it.",
    seatingAction: "Prepare a proposal",
    designTitle: "Invitation designs can be prepared for {event}",
    designWhy:
      "No guests yet, so this is the calm moment to look at designs. Your assistant prepares options to review — nothing is applied or sent.",
    designAction: "See design options",
    clearTitle: "{event} looks ready",
    clearWhy:
      "Checked just now: the guest list is clean and readiness found nothing blocking. Your assistant stays one tap away if you want a proposal or another check.",
    clearAction: "Open your assistant",
    yourEvent: "your event",
  },
  ar: {
    stripLabel: "الخطوة المقترحة الجاية",
    dismiss: "مش دلوقتي",
    allTools: "كل أدوات المساعد",
    proposalTitle: "في اقتراح مستني قرارك",
    proposalWhy:
      "اتجهّز {count} لـ{event}. مفيش حاجة هتتطبق غير لما توافق على التغيير نفسه — وتقدر ترفضه كمان.",
    proposalAction: "راجعه",
    blockedTitle: "في حاجة معطّلة {event}",
    blockedWhy:
      "فحص الجاهزية لقى {count} مشكلة معطّلة في أقرب مناسبة ليك. شوفها بكلام واضح قبل ما اليوم يقرّب.",
    blockedAction: "شوف المشاكل",
    qualityTitle: "قايمة ضيوفك محتاجة نظرة",
    qualityWhy:
      "فحص قايمة الضيوف لقى {count} ملاحظة على {parties} مجموعة في {event} — تكرار أو بيانات ناقصة بتظهر عند الباب لو محدش بص دلوقتي. مفيش حاجة هتتدمج أو تتغير من نفسها.",
    qualityAction: "شوف الملاحظات",
    approvalsTitle: "في ضيوف مستنيين موافقتك",
    approvalsWhy:
      "{count} ضيف في {event} طلبوا ييجوا ومستنيينك. الموافقة بضغطتك انت، واحد واحد.",
    approvalsAction: "قرّر",
    deadlineTitle: "ميعاد تسليم الأعداد متحدد لـ{event}",
    deadlineWhy:
      "أعداد القاعة بتطلع من ضيوفك المؤكدين. راجع أعداد الوجبات قبل الميعاد عشان الأرقام اللي تسلمها تبقى مظبوطة.",
    deadlineAction: "راجع الأعداد",
    nonRespondersTitle: "في ضيوف لسه مردّوش",
    nonRespondersWhy:
      "{count} ضيف في {event} لسه مردّوش. القايمة جاهزة تتابعهم بنفسك — مفيش حاجة هتتبعت من نفسها.",
    nonRespondersAction: "شوف مين",
    attentionTitle: "{event} قرّبت، وفي حاجات تتبص عليها",
    attentionWhy:
      "فحص الجاهزية لقى {count} حاجة تستاهل نظرة في أقرب مناسبة ليك. نظرة سريعة دلوقتي أحسن من مفاجأة يومها.",
    attentionAction: "بص عليها",
    seatingTitle: "ممكن يتجهّز توزيع مقاعد لـ{event}",
    seatingWhy:
      "{count} ضيف أكّدوا والقاعة متحددة. مساعدك يقدر يجهّز اقتراح توزيع تراجعه — مفيش ضيف هيتنقل غير بموافقتك.",
    seatingAction: "جهّز اقتراح",
    designTitle: "ممكن تتجهّز تصميمات دعوة لـ{event}",
    designWhy:
      "لسه مفيش ضيوف، فده الوقت الهادي تبص على التصميمات. مساعدك بيجهّز اختيارات تراجعها — مفيش حاجة هتتطبق أو تتبعت.",
    designAction: "شوف اختيارات التصميم",
    clearTitle: "{event} شكلها جاهزة",
    clearWhy:
      "اتفحصت دلوقتي: قايمة الضيوف نضيفة والجاهزية ملقتش حاجة معطّلة. مساعدك على بعد ضغطة لو عايز اقتراح أو فحص تاني.",
    clearAction: "افتح مساعدك",
    yourEvent: "مناسبتك",
  },
} as const;

export type SmartStripCopy = (typeof COPY)["en"];
export const smartStripCopy = (lang: Lang): SmartStripCopy =>
  COPY[lang] as SmartStripCopy;

/** Ranked suggestions, most consequential first. Empty = no strip. */
export function smartSuggestions(
  lang: Lang,
  signals: SmartSignals,
): SmartSuggestion[] {
  const copy = smartStripCopy(lang);
  const n = (v: number) => formatCount(lang, v);
  const out: SmartSuggestion[] = [];
  const near = signals.nearest;
  const checks = signals.checks;

  if (signals.pendingProposals > 0) {
    out.push({
      kind: "proposal-waiting",
      id: `proposal-waiting:${signals.pendingProposals}`,
      title: copy.proposalTitle,
      why: fillTemplate(copy.proposalWhy, {
        count: n(signals.pendingProposals),
        event: signals.pendingEventName ?? copy.yourEvent,
      }),
      action: copy.proposalAction,
      href: "/agent#agent-approvals",
    });
  }
  if (near && checks?.verdict === "blocked") {
    out.push({
      kind: "readiness-blocked",
      id: `readiness-blocked:${near.id}:${checks.blocks}`,
      title: fillTemplate(copy.blockedTitle, { event: near.name }),
      why: fillTemplate(copy.blockedWhy, { count: n(checks.blocks) }),
      action: copy.blockedAction,
      href: "/agent#agent-checks",
    });
  }
  if (near && checks && checks.qualityIssues > 0) {
    out.push({
      kind: "guest-quality",
      id: `guest-quality:${near.id}:${checks.qualityIssues}:${checks.qualityParties}`,
      title: copy.qualityTitle,
      why: fillTemplate(copy.qualityWhy, {
        count: n(checks.qualityIssues),
        parties: n(checks.qualityParties),
        event: near.name,
      }),
      action: copy.qualityAction,
      href: "/agent#agent-checks",
    });
  }
  const need = (kind: SmartNeed["kind"]) =>
    signals.needs.find((x) => x.kind === kind);
  const approvals = need("approvals");
  if (approvals && (approvals.count ?? 0) > 0) {
    out.push({
      kind: "guest-approvals",
      id: `guest-approvals:${approvals.eventId}:${approvals.count}`,
      title: copy.approvalsTitle,
      why: fillTemplate(copy.approvalsWhy, {
        count: n(approvals.count ?? 0), event: approvals.eventName,
      }),
      action: copy.approvalsAction,
      href: `/events/${approvals.eventId}#non-responders`,
    });
  }
  const deadline = need("deadline");
  if (deadline) {
    out.push({
      kind: "deadline",
      id: `deadline:${deadline.eventId}`,
      title: fillTemplate(copy.deadlineTitle, { event: deadline.eventName }),
      why: copy.deadlineWhy,
      action: copy.deadlineAction,
      href: `/events/${deadline.eventId}#meals`,
    });
  }
  const silent = need("nonResponders");
  if (silent && (silent.count ?? 0) > 0) {
    out.push({
      kind: "non-responders",
      id: `non-responders:${silent.eventId}:${silent.count}`,
      title: copy.nonRespondersTitle,
      why: fillTemplate(copy.nonRespondersWhy, {
        count: n(silent.count ?? 0), event: silent.eventName,
      }),
      action: copy.nonRespondersAction,
      href: `/events/${silent.eventId}#non-responders`,
    });
  }
  if (near && checks?.verdict === "attention" && checks.warnings > 0
    && checks.qualityIssues === 0) {
    out.push({
      kind: "readiness-attention",
      id: `readiness-attention:${near.id}:${checks.warnings}`,
      title: fillTemplate(copy.attentionTitle, { event: near.name }),
      why: fillTemplate(copy.attentionWhy, { count: n(checks.warnings) }),
      action: copy.attentionAction,
      href: "/agent#agent-checks",
    });
  }
  // Opportunities last, only when the event's own data makes them
  // real — never a feature nag (persona-true defaults).
  if (near?.hasVenue && (near.confirmed ?? 0) >= 10
    && (near.daysUntil === null || near.daysUntil > 0)) {
    out.push({
      kind: "seating-proposal",
      id: `seating-proposal:${near.id}:${near.confirmed}`,
      title: fillTemplate(copy.seatingTitle, { event: near.name }),
      why: fillTemplate(copy.seatingWhy, { count: n(near.confirmed ?? 0) }),
      action: copy.seatingAction,
      href: "/agent#agent-request",
    });
  }
  if (near && near.invited === 0) {
    out.push({
      kind: "design-proposal",
      id: `design-proposal:${near.id}`,
      title: fillTemplate(copy.designTitle, { event: near.name }),
      why: copy.designWhy,
      action: copy.designAction,
      href: "/agent#agent-request",
    });
  }
  if (near && checks?.verdict === "ready" && checks.qualityIssues === 0
    && out.length === 0) {
    out.push({
      kind: "all-clear",
      id: `all-clear:${near.id}`,
      title: fillTemplate(copy.clearTitle, { event: near.name }),
      why: copy.clearWhy,
      action: copy.clearAction,
      href: "/prepared#waiting",
    });
  }
  return out;
}
