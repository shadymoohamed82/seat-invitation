/**
 * One contextual hint at a time (shape S10, plan §5.4).
 *
 * The little teddy points at the one next step on the current
 * organizer screen. Discipline, by construction:
 * - at most one hint per surface renders (first undismissed in
 *   priority order wins; the rest wait their turn);
 * - dismissing is permanent for that hint on this device
 *   (localStorage, no account, no tracking) — never repeats;
 * - hints exist only for organizer rooms named here; guest,
 *   door and formal invitation surfaces have no surface id, so
 *   no hint can ever render there.
 * He stays unnamed and draggable as everywhere (the shell's
 * companion); this card is his words, not a second mascot.
 */

export type HintSurface = "home" | "prepared";

export interface ContextualHintDef {
  id: string;
  surface: HintSurface;
  href?: string;
  en: { text: string; action?: string };
  ar: { text: string; action?: string };
}

export const CONTEXTUAL_HINTS: readonly ContextualHintDef[] = [
  {
    // Home hints start only once an occasion exists: a brand-new
    // account is already taught by Today + the empty state, and
    // a second voice saying the same thing is crowd, not help.
    id: "home-send-one-first",
    surface: "home",
    href: "/help#journeys",
    en: {
      text: "Sending for the first time? Send your link to one person first and watch their reply arrive.",
      action: "See how sending works",
    },
    ar: {
      text: "بتبعت لأول مرة؟ ابعت رابطك لشخص واحد الأول وتابع ردّه وهو بيوصلك.",
      action: "شوف الإرسال بيشتغل إزاي",
    },
  },
  {
    id: "home-reuse-last-time",
    surface: "home",
    href: "/help#journeys",
    en: {
      text: "Doing this again? A finished occasion can start the next one — design and details carry over.",
      action: "See how reuse works",
    },
    ar: {
      text: "بتعملها تاني؟ المناسبة اللي خلصت تقدر تبدأ اللي بعدها، والتصميم والتفاصيل بيتنقلوا.",
      action: "شوف إعادة الاستخدام",
    },
  },
  {
    id: "prepared-you-approve",
    surface: "prepared",
    en: {
      text: "Everything here waits for you. Nothing is ever sent to your guests for you.",
    },
    ar: {
      text: "كل حاجة هنا مستنياك. مفيش حاجة بتتبعت لضيوفك بدالك أبدا.",
    },
  },
] as const;

export function hintStorageKey(id: string): string {
  return `si-hint-dismissed:${id}`;
}

/** The one hint for a surface, or null when all are dismissed. */
export function pickHint(
  surface: HintSurface,
  dismissed: ReadonlySet<string>,
): ContextualHintDef | null {
  return (
    CONTEXTUAL_HINTS.find(
      (h) => h.surface === surface && !dismissed.has(h.id),
    ) ?? null
  );
}

export const HINT_DISMISS_COPY = {
  en: "Dismiss this hint",
  ar: "اقفل التلميح ده",
} as const;
