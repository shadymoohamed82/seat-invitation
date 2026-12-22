/**
 * Plain EN/AR copy for the organizer agent surface (/agent).
 * Local structured copy, the approval-label precedent: the i18n
 * dictionaries are at their cap and this slice does not edit
 * them. Language purity is pinned by tests — English carries no
 * Arabic, Arabic carries no English words ({placeholders} are
 * code, filled with localized counts before rendering).
 *
 * Honesty rules in the wording itself: the assistant *prepares*
 * and *checks*; the organizer decides and applies. Nothing here
 * promises sending, applying, or a model — the deterministic
 * core works from the organizer's own event, and the copy says
 * exactly that. The little teddy is never named.
 */
import type { Lang } from "@/lib/i18n-core";

export type AgentCapabilityId =
  | "design" | "venue" | "seating" | "guestQuality"
  | "readiness" | "analytics" | "rename";

export interface AgentCopy {
  title: string;
  heroWhat: string;
  heroNever: string;
  signIn: string;
  signInAction: string;
  capabilitiesTitle: string;
  capabilities: Record<AgentCapabilityId, {
    title: string; what: string; never: string; action: string;
  }>;
  requestTitle: string;
  requestWhat: string;
  eventLabel: string;
  noEvents: string;
  loadError: string;
  kindDesign: string;
  kindVenue: string;
  kindSeating: string;
  moodLabel: string;
  moodAny: string;
  moods: Record<string, string>;
  venueLabel: string;
  venueHint: string;
  prepare: string;
  preparing: string;
  prepared: string;
  prepareError: string;
  errorEvent: string;
  errorMood: string;
  errorDescription: string;
  checksTitle: string;
  checksWhat: string;
  checksLoadError: string;
  verdictReady: string;
  verdictAttention: string;
  verdictBlocked: string;
  daysUntil: string;
  daysToday: string;
  daysPast: string;
  cleanLine: string;
  issuesTitle: string;
  issueLines: Record<string, string>;
  venueCounts: string;
  entryTitle: string;
  entryWhat: string;
  entryAction: string;
}

const en: AgentCopy = {
  title: "Your assistant",
  heroWhat:
    "Your assistant works from your own event — its designs, " +
    "its hall, its guest list — and prepares proposals and " +
    "checks for you to review.",
  heroNever:
    "It never sends anything to your guests and never applies " +
    "a change on its own. Every proposal waits for your " +
    "decision below, and you can reject any of them.",
  signIn: "Sign in with your organizer account to use your assistant.",
  signInAction: "Sign in",
  capabilitiesTitle: "What your assistant can do",
  capabilities: {
    design: {
      title: "Different invitation designs",
      what: "Prepares three other looks for your invitation, " +
        "in a mood you choose, ready for you to compare.",
      never: "Your current design stays until you choose another.",
      action: "Ask for designs",
    },
    venue: {
      title: "A hall layout proposal",
      what: "Describe your hall in your own words — tables, " +
        "seats, a dance floor — and get a layout proposal " +
        "to review.",
      never: "No hall is created or changed by asking.",
      action: "Ask for a layout",
    },
    seating: {
      title: "A seating plan proposal",
      what: "Looks at your confirmed guests and your tables " +
        "and prepares a seating plan you can review first.",
      never: "No guest is moved by asking.",
      action: "Ask for a seating plan",
    },
    guestQuality: {
      title: "A guest-list check",
      what: "Finds duplicate rows, missing phone numbers and " +
        "other list problems before they reach the door.",
      never: "Nothing is merged, edited or sent.",
      action: "See the check",
    },
    readiness: {
      title: "Are we ready?",
      what: "One honest verdict on the whole event — date, " +
        "capacity, replies, meals, seating — with the few " +
        "things worth your attention.",
      never: "A simple confirmation-only occasion is a valid " +
        "shape, never a problem.",
      action: "See readiness",
    },
    analytics: {
      title: "How the event is doing",
      what: "Counts only: invited, responded, confirmed, " +
        "arrived, and what is worth your attention.",
      never: "Reading this changes nothing and sends nothing.",
      action: "See the counts",
    },
    rename: {
      title: "Prepare a new event name",
      what: "Prepares a rename of one of your events so you " +
        "can approve the exact new name before it changes.",
      never: "The name changes only after you approve it.",
      action: "Prepare a rename",
    },
  },
  requestTitle: "Ask for a proposal",
  requestWhat:
    "Choose one of your events and what to prepare. The " +
    "proposal waits below for your decision — asking changes " +
    "nothing by itself.",
  eventLabel: "Your event",
  noEvents:
    "You have no events yet, so there is nothing to prepare " +
    "a proposal for.",
  loadError: "Your events could not be loaded. Reload and try again.",
  kindDesign: "Invitation designs",
  kindVenue: "Hall layout",
  kindSeating: "Seating plan",
  moodLabel: "Mood (optional)",
  moodAny: "Surprise me",
  moods: {
    warm: "Warm", cool: "Cool", garden: "Garden",
    night: "Night", minimal: "Minimal", romantic: "Romantic",
  },
  venueLabel: "Your hall, in your own words",
  venueHint:
    "For example: 10 round tables of 8, a head table, " +
    "and a dance floor.",
  prepare: "Prepare this proposal",
  preparing: "Preparing…",
  prepared:
    "Prepared and waiting for your decision below. " +
    "Nothing has changed yet.",
  prepareError:
    "That did not work. Nothing was prepared — check the " +
    "details and try again.",
  errorEvent: "Choose one of your events first.",
  errorMood: "Choose one of the moods shown, or surprise me.",
  errorDescription:
    "Describe the hall in a few words (up to 500 characters).",
  checksTitle: "Guest list and readiness",
  checksWhat:
    "Counts only, from your own event. These checks read " +
    "your list; they never merge, edit or send anything.",
  checksLoadError: "The check could not be loaded. Reload and try again.",
  verdictReady: "Ready — nothing needs your attention right now.",
  verdictAttention: "Mostly ready — a few things want your attention.",
  verdictBlocked: "Not ready yet — something below needs you first.",
  daysUntil: "{days} days until the event.",
  daysToday: "The event is today.",
  daysPast: "The event date has passed.",
  cleanLine: "Your guest list looks clean — no duplicates or gaps found.",
  issuesTitle: "Worth fixing in your guest list",
  issueLines: {
    duplicate_exact:
      "{parties} parties look like exact duplicates " +
      "({extraRows} extra rows) — merge or remove them yourself.",
    duplicate_name:
      "{parties} parties share the same name — check they are " +
      "different people.",
    duplicate_phone:
      "{parties} parties share the same phone number — check " +
      "the shared numbers.",
    missing_phone:
      "{parties} parties have no phone number — add the " +
      "missing numbers yourself.",
    invalid_phone:
      "{parties} parties have a phone number that looks " +
      "wrong — fix those numbers yourself.",
    blank_name:
      "{parties} parties have no name — name those rows yourself.",
    party_size_invalid:
      "{parties} parties have an impossible party size — " +
      "fix those sizes yourself.",
    party_size_large:
      "{parties} parties are unusually large — confirm them " +
      "yourself.",
    party_over_seat_cap:
      "{parties} parties are larger than the places you set — " +
      "confirm them yourself.",
    confirmed_without_meal:
      "{parties} confirmed parties have no meal choice yet — " +
      "collect the missing choices yourself.",
    declined_with_seats:
      "{parties} declined parties still hold seats — release " +
      "those seats yourself.",
    section_unassigned:
      "{parties} parties have no hall section yet — assign " +
      "their halls yourself.",
  },
  venueCounts: "{tables} tables · {seats} seats",
  entryTitle: "Your assistant",
  entryWhat:
    "Designs, hall layout, seating, guest-list checks and " +
    "readiness — prepared for your decision, never applied " +
    "or sent on its own.",
  entryAction: "Open your assistant",
};

const ar: AgentCopy = {
  title: "مساعدك",
  heroWhat:
    "مساعدك بيشتغل من مناسبتك نفسها — تصميماتها وقاعتها " +
    "وقائمة ضيوفها — وبيجهز لك اقتراحات وفحوصات تراجعها بنفسك.",
  heroNever:
    "هو عمره ما بيبعت حاجة لضيوفك وعمره ما بيطبق تغيير " +
    "لوحده. كل اقتراح بيستنى قرارك تحت، وتقدر ترفض أي واحد فيهم.",
  signIn: "سجل دخولك بحساب المنظم عشان تستخدم مساعدك.",
  signInAction: "تسجيل الدخول",
  capabilitiesTitle: "مساعدك يقدر يعمل إيه",
  capabilities: {
    design: {
      title: "تصميمات مختلفة للدعوة",
      what: "بيجهز ثلاثة أشكال تانية لدعوتك بالمزاج اللي " +
        "تختاره، جاهزين تقارن بينهم.",
      never: "تصميمك الحالي بيفضل زي ما هو لحد ما تختار غيره.",
      action: "اطلب تصميمات",
    },
    venue: {
      title: "اقتراح لتخطيط القاعة",
      what: "اوصف قاعتك بكلامك — طاولات وكراسي وساحة رقص — " +
        "وخد اقتراح تخطيط تراجعه.",
      never: "مفيش قاعة هتتنشأ أو تتغير لمجرد إنك طلبت.",
      action: "اطلب تخطيط",
    },
    seating: {
      title: "اقتراح لخطة المقاعد",
      what: "بيشوف ضيوفك المؤكدين وطاولاتك وبيجهز خطة " +
        "مقاعد تراجعها الأول.",
      never: "مفيش ضيف هيتنقل لمجرد إنك طلبت.",
      action: "اطلب خطة مقاعد",
    },
    guestQuality: {
      title: "فحص قائمة الضيوف",
      what: "بيلاقي الصفوف المكررة وأرقام التليفون الناقصة " +
        "ومشاكل القائمة قبل ما توصل للباب.",
      never: "مفيش حاجة بتتدمج أو تتعدل أو تتبعت.",
      action: "شوف الفحص",
    },
    readiness: {
      title: "إحنا جاهزين؟",
      what: "حكم واحد صادق على المناسبة كلها — التاريخ " +
        "والسعة والردود والوجبات والمقاعد — مع الحاجات " +
        "القليلة اللي تستاهل انتباهك.",
      never: "المناسبة البسيطة بتأكيد الحضور بس شكل صحيح، " +
        "مش مشكلة أبدا.",
      action: "شوف الجاهزية",
    },
    analytics: {
      title: "المناسبة ماشية إزاي",
      what: "أعداد بس: المدعوين واللي ردوا والمؤكدين واللي " +
        "وصلوا، وإيه اللي يستاهل انتباهك.",
      never: "قراءة ده مش بتغير حاجة ومش بتبعت حاجة.",
      action: "شوف الأعداد",
    },
    rename: {
      title: "تجهيز اسم جديد للمناسبة",
      what: "بيجهز تغيير اسم واحدة من مناسباتك عشان توافق " +
        "على الاسم الجديد بالظبط قبل ما يتغير.",
      never: "الاسم بيتغير بس بعد ما توافق عليه.",
      action: "جهز تغيير الاسم",
    },
  },
  requestTitle: "اطلب اقتراح",
  requestWhat:
    "اختار واحدة من مناسباتك وإيه اللي يتجهز. الاقتراح " +
    "بيستنى قرارك تحت — الطلب لوحده مش بيغير حاجة.",
  eventLabel: "مناسبتك",
  noEvents: "لسه معندكش مناسبات، فمفيش حاجة يتجهز لها اقتراح.",
  loadError: "مناسباتك مقدرتش تتحمل. حدث الصفحة وحاول تاني.",
  kindDesign: "تصميمات الدعوة",
  kindVenue: "تخطيط القاعة",
  kindSeating: "خطة المقاعد",
  moodLabel: "المزاج (اختياري)",
  moodAny: "فاجئني",
  moods: {
    warm: "دافئ", cool: "بارد", garden: "حديقة",
    night: "ليلي", minimal: "بسيط", romantic: "رومانسي",
  },
  venueLabel: "قاعتك بكلامك",
  venueHint: "مثلا: ١٠ طاولات دائرية كل واحدة ٨، وطاولة رئيسية، وساحة رقص.",
  prepare: "جهز الاقتراح ده",
  preparing: "بيتجهز…",
  prepared: "اتجهز وبيستنى قرارك تحت. مفيش حاجة اتغيرت لسه.",
  prepareError:
    "ده منفعش. مفيش حاجة اتجهزت — راجع التفاصيل وحاول تاني.",
  errorEvent: "اختار واحدة من مناسباتك الأول.",
  errorMood: "اختار مزاج من اللي ظاهرين، أو فاجئني.",
  errorDescription: "اوصف القاعة بكلمات قليلة (لحد ٥٠٠ حرف).",
  checksTitle: "قائمة الضيوف والجاهزية",
  checksWhat:
    "أعداد بس، من مناسبتك نفسها. الفحوصات دي بتقرأ " +
    "قائمتك؛ عمرها ما بتدمج أو تعدل أو تبعت حاجة.",
  checksLoadError: "الفحص مقدرش يتحمل. حدث الصفحة وحاول تاني.",
  verdictReady: "جاهزين — مفيش حاجة محتاجة انتباهك دلوقتي.",
  verdictAttention: "جاهزين تقريبا — حاجات قليلة عايزة انتباهك.",
  verdictBlocked: "لسه مش جاهزين — في حاجة تحت محتاجاك الأول.",
  daysUntil: "فاضل {days} يوم على المناسبة.",
  daysToday: "المناسبة النهاردة.",
  daysPast: "تاريخ المناسبة عدى.",
  cleanLine: "قائمة ضيوفك شكلها نظيفة — مفيش تكرار أو نقص لقيناه.",
  issuesTitle: "يستاهل يتصلح في قائمة ضيوفك",
  issueLines: {
    duplicate_exact:
      "{parties} مجموعة شكلها تكرار بالظبط ({extraRows} صف " +
      "زيادة) — ادمجهم أو شيلهم بنفسك.",
    duplicate_name:
      "{parties} مجموعة بنفس الاسم — اتأكد إنهم أشخاص مختلفين.",
    duplicate_phone:
      "{parties} مجموعة بنفس رقم التليفون — راجع الأرقام المشتركة.",
    missing_phone:
      "{parties} مجموعة معندهاش رقم تليفون — ضيف الأرقام " +
      "الناقصة بنفسك.",
    invalid_phone:
      "{parties} مجموعة رقم تليفونها شكله غلط — صلح " +
      "الأرقام دي بنفسك.",
    blank_name: "{parties} مجموعة معندهاش اسم — سمي الصفوف دي بنفسك.",
    party_size_invalid:
      "{parties} مجموعة عددها مستحيل — صلح الأعداد دي بنفسك.",
    party_size_large:
      "{parties} مجموعة عددها كبير بشكل غير معتاد — أكدهم بنفسك.",
    party_over_seat_cap:
      "{parties} مجموعة أكبر من الأماكن اللي حددتها — أكدهم بنفسك.",
    confirmed_without_meal:
      "{parties} مجموعة مؤكدة لسه مختارتش وجبة — اجمع " +
      "الاختيارات الناقصة بنفسك.",
    declined_with_seats:
      "{parties} مجموعة اعتذرت ولسه ماسكة مقاعد — حرر " +
      "المقاعد دي بنفسك.",
    section_unassigned:
      "{parties} مجموعة لسه معندهاش قاعة — حدد قاعاتهم بنفسك.",
  },
  venueCounts: "{tables} طاولة · {seats} كرسي",
  entryTitle: "مساعدك",
  entryWhat:
    "تصميمات وتخطيط قاعة ومقاعد وفحص قائمة ضيوف وجاهزية — " +
    "بيتجهزوا لقرارك، وعمرهم ما بيتطبقوا أو يتبعتوا لوحدهم.",
  entryAction: "افتح مساعدك",
};

export const agentCopy: Record<Lang, AgentCopy> = { en, ar };
