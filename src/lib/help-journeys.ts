/**
 * Help as journeys, not docs (shape S10, plan §5.6).
 *
 * "I want to…" paths in the person's own words — each at most
 * four steps, each step a real screen, the last step landing
 * where the thing is actually done. Local bilingual copy (the
 * platform-map pattern; one language rendered, purity by
 * construction). No new routes are invented here: a journey
 * that needs a screen we do not have is a shape bug, not copy.
 */

export type HelpJourneyId = "make" | "send" | "replies" | "door" | "reuse";

export interface HelpJourneyStep {
  en: string;
  ar: string;
}

export interface HelpJourney {
  id: HelpJourneyId;
  en: string;
  ar: string;
  /** The real screen the journey ends on. */
  href: string;
  /** Signed-out first step: a real preview before any sign-in
   *  wall (Efficiency37 defect 5). Distinct per journey. */
  previewHref: string;
  previewEn: string;
  previewAr: string;
  actionEn: string;
  actionAr: string;
  steps: readonly HelpJourneyStep[];
}

export const HELP_JOURNEYS: readonly HelpJourney[] = [
  {
    id: "make",
    en: "I want to make my invitation",
    ar: "عايز أعمل دعوتي",
    href: "/studio",
    previewHref: "/templates",
    previewEn: "See the invitations first",
    previewAr: "شوف الدعوات الأول",
    actionEn: "Start with your names",
    actionAr: "ابدأ بأسمائكم",
    steps: [
      { en: "Start with your names — see it take shape", ar: "ابدأ بأسمائكم وشوفها وهي بتتكوّن" },
      { en: "Or pick a design you love first", ar: "أو اختر تصميم يعجبك الأول" },
      { en: "Make it yours, then save it to your account", ar: "خلّيها بتاعتك واحفظها في حسابك" },
    ],
  },
  {
    id: "send",
    en: "I want to send my invitation",
    ar: "عايز أبعت دعوتي",
    href: "/home#events",
    previewHref: "/templates/sample/wedding",
    previewEn: "Open a sample invitation",
    previewAr: "افتح دعوة تجريبية",
    actionEn: "Open my occasions",
    actionAr: "افتح مناسباتي",
    steps: [
      { en: "Open your occasion", ar: "افتح مناسبتك" },
      { en: "Copy the invitation link from its share step", ar: "انسخ رابط الدعوة من خطوة المشاركة" },
      { en: "Send it yourself, to one person first", ar: "ابعتها بنفسك، لشخص واحد الأول" },
    ],
  },
  {
    id: "replies",
    en: "I want to see who replied",
    ar: "عايز أشوف مين ردّ",
    href: "/home#events",
    previewHref: "/solutions/weddings",
    previewEn: "See how replies arrive",
    previewAr: "شوف الردود بتوصل إزاي",
    actionEn: "Open my occasions",
    actionAr: "افتح مناسباتي",
    steps: [
      { en: "Open your occasion", ar: "افتح مناسبتك" },
      { en: "See who still needs a gentle nudge, prepared for you", ar: "شوف مين لسه محتاج تذكير لطيف، جاهز ليك" },
      { en: "Watch each reply arrive beside their name", ar: "تابع كل رد وهو بيوصلك جنب اسم صاحبه" },
    ],
  },
  {
    id: "door",
    en: "I want to set up the door",
    ar: "عايز أجهّز الباب",
    href: "/home#events",
    previewHref: "/solutions/venues",
    previewEn: "See the door night",
    previewAr: "شوف ليلة الباب",
    actionEn: "Open my occasions",
    actionAr: "افتح مناسباتي",
    steps: [
      { en: "Open your occasion", ar: "افتح مناسبتك" },
      { en: "Turn on entry codes only if your night needs them", ar: "شغّل أكواد الدخول بس لو ليلتك محتاجاها" },
      { en: "Give your door team their own sign-in for the night", ar: "ادّي فريق الباب دخولهم الخاص لليلة" },
    ],
  },
  {
    id: "reuse",
    en: "I want to reuse last time",
    ar: "عايز أعيد استخدام المرة اللي فاتت",
    href: "/home#events",
    previewHref: "/templates",
    previewEn: "Browse designs to reuse",
    previewAr: "اتفرج على تصميمات تعيد استخدامها",
    actionEn: "Find my finished occasion",
    actionAr: "دوّر على مناسبتي اللي خلصت",
    steps: [
      { en: "Find the finished occasion", ar: "دوّر على المناسبة اللي خلصت" },
      { en: "Start the new one from its design and details", ar: "ابدأ الجديدة من تصميمها وتفاصيلها" },
      { en: "Change the names and date — the rest is already yours", ar: "غيّر الأسماء والتاريخ، والباقي جاهز بتاعك" },
    ],
  },
] as const;

export function helpJourneys(lang: "en" | "ar") {
  return HELP_JOURNEYS.map((j) => ({
    id: j.id,
    title: j[lang],
    href: j.href,
    previewHref: j.previewHref,
    preview: lang === "ar" ? j.previewAr : j.previewEn,
    action: lang === "ar" ? j.actionAr : j.actionEn,
    steps: j.steps.map((s) => ({ label: s[lang] })),
  }));
}

export const HELP_JOURNEYS_COPY = {
  en: {
    title: "I want to…",
    what: "Pick the thing you came for. Each path is a few steps and ends on the real screen where it happens.",
  },
  ar: {
    title: "عايز…",
    what: "اختر الحاجة اللي جاي عشانها. كل طريق خطوات قليلة وبيخلص في الشاشة الحقيقية اللي بيحصل فيها.",
  },
} as const;

/**
 * Empty states teach by example (plan §5.5): a worked picture
 * of what will be here, plus the one action that starts it —
 * never a blank grid, never a lecture.
 */
export const EMPTY_COPY = {
  en: {
    occasionsSample: "See a finished sample first",
    guestsExample:
      "Send your link to one person first — watch their reply arrive here beside their name.",
  },
  ar: {
    occasionsSample: "شوف مثال جاهز الأول",
    guestsExample:
      "ابعت رابطك لشخص واحد الأول، وتابع ردّه وهو بيوصلك هنا جنب اسمه.",
  },
} as const;
