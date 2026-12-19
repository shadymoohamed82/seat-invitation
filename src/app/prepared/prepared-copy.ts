/**
 * Plain EN/AR copy for the Prepared-for-you room (shape S6).
 * Local structured copy, the agent-copy precedent: dictionaries
 * are at their cap. Purity pinned by tests/shape-s6-*. The teddy
 * is never named; the promise is in the wording itself.
 */
import type { Lang } from "@/lib/i18n-core";

export interface PreparedCopy {
  title: string;
  heroWhat: string;
  promise: string;
  signIn: string;
  signInAction: string;
  waiting: string;
  waitingWhat: string;
  watching: string;
  watchingWhat: string;
  done: string;
  doneWhat: string;
  waitingEmpty: string;
  integrations: string;
  integrationsWhat: string;
  settingsTitle: string;
  settingsWhat: string;
  developerCorner: string;
}

export const PREPARED_COPY: Record<Lang, PreparedCopy> = {
  en: {
    title: "Prepared for you",
    heroWhat:
      "One room for everything prepared for you: what waits for " +
      "your decision, what is being watched, and what is done.",
    promise:
      "Your assistant never sends anything to your guests, never " +
      "publishes anything, and never deletes anything for you. " +
      "Every exact change waits here for your decision.",
    signIn: "Sign in with your organizer account to see what is prepared for you.",
    signInAction: "Sign in",
    waiting: "Waiting for you",
    waitingWhat: "Decisions and prepared drafts. Nothing moves until you decide.",
    watching: "Watching",
    watchingWhat:
      "Ask for a proposal, or let reminders watch your occasions. " +
      "Pause anything, any time.",
    done: "Done",
    doneWhat: "What already happened, and honest checks on your occasion.",
    waitingEmpty: "Nothing is waiting for you right now.",
    integrations: "Integrations",
    integrationsWhat:
      "For developers: notes to your own program live in Settings.",
    settingsTitle: "Settings — Integrations",
    settingsWhat:
      "The developer corner. Your own program can receive a short " +
      "note when something happens — only after you approve that exact note.",
    developerCorner: "Developer corner",
  },
  ar: {
    title: "جاهز لك",
    heroWhat:
      "مكان واحد لكل اللي اتجهز لك: اللي مستني قرارك، واللي " +
      "بيتراقب، واللي خلص.",
    promise:
      "المساعد عمره ما بيبعت حاجة لضيوفك، ولا بينشر حاجة، ولا " +
      "بيمسح حاجة بدالك. كل تغيير بالظبط بيستنى هنا قرارك.",
    signIn: "سجل دخولك بحساب المنظم عشان تشوف اللي اتجهز لك.",
    signInAction: "سجل دخولك",
    waiting: "مستني قرارك",
    waitingWhat: "قرارات ومسودات متجهزة. مفيش حاجة هتتحرك غير بقرارك.",
    watching: "بيتراقب",
    watchingWhat:
      "اطلب اقتراح، أو خلي التذكيرات تراقب مناسباتك. وقف أي " +
      "حاجة في أي وقت.",
    done: "خلص",
    doneWhat: "اللي حصل خلاص، وفحوصات صادقة على مناسبتك.",
    waitingEmpty: "مفيش حاجة مستنياك دلوقتي.",
    integrations: "الربط مع برامجك",
    integrationsWhat: "للمطورين: الملاحظات لبرنامجك موجودة في الإعدادات.",
    settingsTitle: "الإعدادات — الربط مع برامجك",
    settingsWhat:
      "ركن المطورين. برنامجك يقدر يستقبل ملاحظة قصيرة لما يحصل " +
      "حاجة — بس بعد ما توافق على الملاحظة دي بالظبط.",
    developerCorner: "ركن المطورين",
  },
};
