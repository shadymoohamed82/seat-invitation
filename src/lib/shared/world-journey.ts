/**
 * World journey — pure leaf (client-safe), leap slice B.
 *
 * Entering a world must answer three questions in that world's own
 * words before any feature is named: who is this for, what does
 * the guest / attendee / client actually see, and what happens
 * next (open the invitation → make it yours → share it / run the
 * door). Specialist platforms never speak one dialect to every
 * world: a wedding tool says couple, seal, one link, reply; a
 * conference tool says organizer, attendees, agenda, door card; a
 * company dinner says guest list, seat, meal; a venue tool says
 * owner, halls, client night. Study, never copy.
 *
 * Copy lives here, leaf-local bilingual — the i18n dictionaries
 * are untouched (solutions.ts precedent) and this leaf is held to
 * the same EN/AR purity by tests/leap-worlds-doors. Presentation
 * only: capability still branches on data, every extra stays an
 * independent opt-in, and no price, lock or registration words
 * reach these guest-facing surfaces.
 */
import type { Lang } from "../i18n-core";
import type { PersonaId } from "./persona-front-door";
import type { SampleKey } from "./template-sample";

export interface JourneyStep {
  title: string;
  what: string;
}

export interface WorldJourney {
  /** Plain words: who this world is for. */
  who: string;
  /** The ritual: what the guest / attendee / client sees first. */
  ritual: string;
  /** Preview action — the preview IS the real invitation. */
  previewLabel: string;
  /** Extras stay choices, named quietly, never forced. */
  optIns: string;
  /** One-line journey for gallery cards. */
  shortJourney: string;
  /** Heading over the journey steps on the sample page. */
  afterLook: string;
  steps: readonly [JourneyStep, JourneyStep, JourneyStep];
}

/** Each persona door previews its own world's invitation. */
export const PERSONA_SAMPLE: Record<PersonaId, SampleKey> = {
  weddings: "wedding",
  companies: "annual-dinner",
  conferences: "conference",
  halls: "halls",
};

const FAMILY_EN = {
  previewLabel: "Open the real invitation",
  afterLook: "After you look, make it yours",
};
const FAMILY_AR = {
  previewLabel: "افتح الدعوة الحقيقية",
  afterLook: "بعد ما تتفرج، خلّيها بتاعتك",
};

const JOURNEYS: Record<SampleKey, Record<Lang, WorldJourney>> = {
  wedding: {
    en: {
      ...FAMILY_EN,
      who: "For the couple and their families",
      ritual:
        "Your guests open one link, tap the seal with your initials, read your names, date and place, and reply in seconds.",
      optIns:
        "That is a complete wedding. Add your hall in three dimensions, seat picking or meal choices only if you want them.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as your guests will", what: "Tap the seal, read the invitation, try the reply — exactly what family and friends will meet." },
        { title: "Make it yours", what: "Your names, your photos, your date and place, section by section, with the invitation changing as you type." },
        { title: "Share one link", what: "Send the one link yourself to everyone you love and watch replies arrive — guests have nothing to show at the door." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "للعرسان وعائلاتهم",
      ritual:
        "ضيوفكم يفتحوا لينك واحد، يضغطوا على الختم بحروف أسمائكم، يقرأوا أسماءكم والميعاد والمكان، ويردّوا في ثواني.",
      optIns:
        "ده فرح كامل. ضيفوا قاعتكم بثلاثة أبعاد أو اختيار المقاعد أو الوجبات بس لو حابين.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفك هيشوفوها", what: "اضغط على الختم، اقرأ الدعوة، وجرّب الرد — بالظبط اللي الأهل والأصحاب هيقابلوه." },
        { title: "خلّيها بتاعتك", what: "أسماؤكم وصوركم والميعاد والمكان، سكشن سكشن، والدعوة بتتغير وانت بتكتب." },
        { title: "شارك لينك واحد", what: "ابعت اللينك الواحد بنفسك لكل اللي بتحبهم وشوف الردود وهي بتوصل — ومفيش حاجة الضيوف يورّوها عند الباب." },
      ],
    },
  },
  engagement: {
    en: {
      ...FAMILY_EN,
      who: "For the couple at the first yes",
      ritual:
        "Your guests open one link, meet the two of you, the date and the place, and reply with a smile.",
      optIns:
        "A hall view, seat picking or meals join only if you want them — the reply alone is complete.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as your guests will", what: "The invitation, the rings moment and the reply, exactly as family will meet them." },
        { title: "Make it yours", what: "Your names, your photos and the evening's details, section by section." },
        { title: "Share one link", what: "One link for everyone you love; replies arrive counted, with nothing to show at the door." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "للعرسان في أول نعم",
      ritual:
        "ضيوفكم يفتحوا لينك واحد، يقابلوكم انتم الاتنين والميعاد والمكان، ويردّوا بابتسامة.",
      optIns:
        "عرض القاعة أو اختيار المقاعد أو الوجبات ينضموا بس لو حابين — الرد لوحده كامل.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفك هيشوفوها", what: "الدعوة ولحظة الشبكة والرد، بالظبط زي ما الأهل هيقابلوهم." },
        { title: "خلّيها بتاعتك", what: "أسماؤكم وصوركم وتفاصيل الليلة، سكشن سكشن." },
        { title: "شارك لينك واحد", what: "لينك واحد لكل اللي بتحبوهم؛ والردود توصل متعدّة، ومفيش حاجة تتورّى عند الباب." },
      ],
    },
  },
  "katb-kitab": {
    en: {
      ...FAMILY_EN,
      who: "For the couple and the families who witness the signing",
      ritual:
        "Your guests open one link and read a quiet invitation — the signing, the place, and a simple reply.",
      optIns:
        "Anything beyond the invitation and the reply joins only if you want it.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as your guests will", what: "A calm invitation with the signing details and the reply, as your families will read it." },
        { title: "Make it yours", what: "Names, date and place in your own words, section by section." },
        { title: "Share one link", what: "One link for everyone who should witness it; replies counted quietly." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "للعرسان والعائلات اللي هتشهد كتب الكتاب",
      ritual:
        "ضيوفكم يفتحوا لينك واحد ويقرأوا دعوة هادية — كتب الكتاب والمكان ورد بسيط.",
      optIns:
        "أي حاجة بعد الدعوة والرد تنضم بس لو حابين.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفك هيشوفوها", what: "دعوة هادية بتفاصيل كتب الكتاب والرد، زي ما عائلاتكم هيقرأوها." },
        { title: "خلّيها بتاعتك", what: "الأسماء والميعاد والمكان بكلماتكم، سكشن سكشن." },
        { title: "شارك لينك واحد", what: "لينك واحد لكل اللي المفروض يشهدوا؛ والردود تتعدّ بهدوء." },
      ],
    },
  },
  henna: {
    en: {
      ...FAMILY_EN,
      who: "For her night with her people",
      ritual:
        "Her guests open one link into colour and music — the night, the place, and a joyful reply.",
      optIns:
        "Photos, programme and anything else join only if you want them.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as her guests will", what: "Colour first, then the details and the reply — as her people will meet them." },
        { title: "Make it yours", what: "Her name, her photos and the night's details, section by section." },
        { title: "Share one link", what: "One link for her whole circle; replies arrive counted." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "لليلتها مع ناسها",
      ritual:
        "ضيوفها يفتحوا لينك واحد على ألوان وموسيقى — الليلة والمكان ورد مليان فرحة.",
      optIns:
        "الصور والبرنامج وأي حاجة تانية تنضم بس لو حابين.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفها هيشوفوها", what: "الألوان الأول، وبعدها التفاصيل والرد — زي ما ناسها هيقابلوهم." },
        { title: "خلّيها بتاعتك", what: "اسمها وصورها وتفاصيل الليلة، سكشن سكشن." },
        { title: "شارك لينك واحد", what: "لينك واحد لدائرتها كلها؛ والردود توصل متعدّة." },
      ],
    },
  },
  birthday: {
    en: {
      ...FAMILY_EN,
      who: "For the one being celebrated and their favourite people",
      ritual:
        "Guests open one link, meet the age in lights, the date and place, and reply in seconds.",
      optIns:
        "Photos, programme or meal choices join only if you want them.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as your guests will", what: "The invitation and the reply, exactly as your people will meet them." },
        { title: "Make it yours", what: "The name, the age, photos and details, section by section." },
        { title: "Share one link", what: "One link for the whole table; replies counted for you." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "لصاحب عيد الميلاد وأحب ناسه",
      ritual:
        "الضيوف يفتحوا لينك واحد، يقابلوا العمر منوّر والميعاد والمكان، ويردّوا في ثواني.",
      optIns:
        "الصور أو البرنامج أو اختيار الوجبات ينضموا بس لو حابين.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفك هيشوفوها", what: "الدعوة والرد، بالظبط زي ما ناسك هيقابلوهم." },
        { title: "خلّيها بتاعتك", what: "الاسم والعمر والصور والتفاصيل، سكشن سكشن." },
        { title: "شارك لينك واحد", what: "لينك واحد للترابيزة كلها؛ والردود تتعدّ ليك." },
      ],
    },
  },
  graduation: {
    en: {
      ...FAMILY_EN,
      who: "For the graduate and everyone proud of them",
      ritual:
        "Guests open one link, read the proud news with date and place, and reply right away.",
      optIns:
        "Photos, programme or a hall view join only if you want them.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as your guests will", what: "The invitation and the reply, as family and friends will read them." },
        { title: "Make it yours", what: "The graduate's name, photos and details, section by section." },
        { title: "Share one link", what: "One link for everyone proud of them; replies arrive counted." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "للخريج وكل اللي فخورين بيه",
      ritual:
        "الضيوف يفتحوا لينك واحد، يقرأوا الخبر الحلو بالميعاد والمكان، ويردّوا على طول.",
      optIns:
        "الصور أو البرنامج أو عرض القاعة ينضموا بس لو حابين.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفك هيشوفوها", what: "الدعوة والرد، زي ما الأهل والأصحاب هيقرأوهم." },
        { title: "خلّيها بتاعتك", what: "اسم الخريج وصوره والتفاصيل، سكشن سكشن." },
        { title: "شارك لينك واحد", what: "لينك واحد لكل اللي فخورين بيه؛ والردود توصل متعدّة." },
      ],
    },
  },
  "baby-shower": {
    en: {
      ...FAMILY_EN,
      who: "For the family welcoming the little one",
      ritual:
        "Guests open one link into a tender welcome — date, place and a simple reply.",
      optIns:
        "Photos or programme join only if you want them; the welcome alone is complete.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as your guests will", what: "The welcome and the reply, as family will meet them." },
        { title: "Make it yours", what: "Names, date and place in your own words, section by section." },
        { title: "Share one link", what: "One link for the family; replies gathered in one place." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "للعائلة وهي بتستقبل الصغير",
      ritual:
        "الضيوف يفتحوا لينك واحد على استقبال حنين — الميعاد والمكان ورد بسيط.",
      optIns:
        "الصور أو البرنامج ينضموا بس لو حابين؛ الاستقبال لوحده كامل.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفك هيشوفوها", what: "الاستقبال والرد، زي ما العائلة هتقابلهم." },
        { title: "خلّيها بتاعتك", what: "الأسماء والميعاد والمكان بكلماتكم، سكشن سكشن." },
        { title: "شارك لينك واحد", what: "لينك واحد للعائلة؛ والردود تتجمع في مكان واحد." },
      ],
    },
  },
  "standing-reception": {
    en: {
      ...FAMILY_EN,
      who: "For a standing reception with an open door",
      ritual:
        "Guests open one link, read the evening and the place, and reply before they come.",
      optIns:
        "A name list at the door or meal choices join only if you want them.",
      shortJourney: "See it as guests → make it yours → share one link",
      steps: [
        { title: "Open it as your guests will", what: "The invitation and the reply, as your guests will meet them." },
        { title: "Make it yours", what: "The evening's name, photos and details, section by section." },
        { title: "Share one link", what: "One link for everyone invited; replies counted before the night." },
      ],
    },
    ar: {
      ...FAMILY_AR,
      who: "لاستقبال واقف وبابه مفتوح",
      ritual:
        "الضيوف يفتحوا لينك واحد، يقرأوا الليلة والمكان، ويردّوا قبل ما ييجوا.",
      optIns:
        "قائمة أسماء عند الباب أو اختيار الوجبات ينضموا بس لو حابين.",
      shortJourney: "شوفها زي الضيوف ← خلّيها بتاعتك ← شارك لينك واحد",
      steps: [
        { title: "افتحها زي ما ضيوفك هيشوفوها", what: "الدعوة والرد، زي ما ضيوفك هيقابلوهم." },
        { title: "خلّيها بتاعتك", what: "اسم الليلة والصور والتفاصيل، سكشن سكشن." },
        { title: "شارك لينك واحد", what: "لينك واحد لكل المدعوين؛ والردود تتعدّ قبل الليلة." },
      ],
    },
  },
  "annual-dinner": {
    en: {
      previewLabel: "Open the real invitation",
      afterLook: "After you look, set up your dinner",
      who: "For the team running the company dinner",
      ritual:
        "Each guest opens their own link, chooses a seat in the hall, picks a meal, and keeps a card for the door.",
      optIns:
        "Seating, meals and the door card are set per dinner — turn off what your night does not need.",
      shortJourney: "See the guest invitation → add your guest list → each guest gets their own link",
      steps: [
        { title: "Open it as a guest will", what: "Invitation, seat picking, meal choice and the door card — the whole guest journey, in order." },
        { title: "Add your guest list", what: "Your guest list goes in once, hall and meals are set once; you watch the hall fill and the counts settle." },
        { title: "Each guest gets their own link", what: "Send each link yourself; at the door their card is scanned and arrivals are counted live." },
      ],
    },
    ar: {
      previewLabel: "افتح الدعوة الحقيقية",
      afterLook: "بعد ما تتفرج، جهّز عشاء شركتك",
      who: "للفريق اللي بيدير عشاء الشركة",
      ritual:
        "كل ضيف يفتح اللينك بتاعه، يختار مقعده في القاعة، يختار وجبته، ويحتفظ ببطاقة للباب.",
      optIns:
        "المقاعد والوجبات وبطاقة الباب بتتظبط لكل عشاء — اقفل اللي ليلتك مش محتاجاه.",
      shortJourney: "شوف دعوة الضيف ← ضيف قائمة ضيوفك ← كل ضيف له لينكه",
      steps: [
        { title: "افتحها زي ما الضيف هيشوفها", what: "الدعوة واختيار المقعد واختيار الوجبة وبطاقة الباب — رحلة الضيف كلها بالترتيب." },
        { title: "ضيف قائمة ضيوفك", what: "الأسماء تدخل، والقاعة والوجبات تتظبط مرة واحدة؛ وانت شايف القاعة بتمتلئ والأعداد بتستقر." },
        { title: "كل ضيف له لينكه", what: "ابعت كل لينك بنفسك؛ وعند الباب بطاقته تتمسح والوصول يتعدّ لحظة بلحظة." },
      ],
    },
  },
  conference: {
    en: {
      previewLabel: "Open the real invitation",
      afterLook: "After you look, set up your conference",
      who: "For conference organizers and their attendees",
      ritual:
        "Each attendee opens their own invitation by name, reads the agenda, confirms, and keeps a card for the door.",
      optIns:
        "A room view, meal choices or questions for attendees join only if your conference needs them.",
      shortJourney: "See the attendee invitation → invite by name → scan cards at the door",
      steps: [
        { title: "Open it as an attendee will", what: "The invitation, the agenda and the confirmation, exactly as attendees will meet them." },
        { title: "Invite attendees by name", what: "Every attendee gets an invitation of their own — no account, nothing to install." },
        { title: "Run the door and read the numbers", what: "Scan cards or find names; confirmed, arrived and still to reply in one calm count." },
      ],
    },
    ar: {
      previewLabel: "افتح الدعوة الحقيقية",
      afterLook: "بعد ما تتفرج، جهّز مؤتمرك",
      who: "لمنظّمي المؤتمرات وحضورهم",
      ritual:
        "كل مشارك يفتح دعوته باسمه، يقرأ جدول اليوم، يؤكد حضوره، ويحتفظ ببطاقة للباب.",
      optIns:
        "عرض القاعة أو اختيار الوجبات أو أسئلة للحضور تنضم بس لو مؤتمرك محتاجها.",
      shortJourney: "شوف دعوة المشارك ← ادعُ بالاسم ← امسح البطاقات عند الباب",
      steps: [
        { title: "افتحها زي ما المشارك هيشوفها", what: "الدعوة وجدول اليوم والتأكيد، بالظبط زي ما الحضور هيقابلوهم." },
        { title: "ادعُ الحضور بالاسم", what: "كل مشارك له دعوته الخاصة — من غير حساب، ومن غير أي تثبيت." },
        { title: "شغّل الباب واقرأ الأرقام", what: "امسح البطاقات أو دوّر على الأسماء؛ المؤكد والواصل واللي لسه ما ردّش في عدّ واحد هادي." },
      ],
    },
  },
  halls: {
    en: {
      previewLabel: "Open a hall night",
      afterLook: "After you look, open your halls",
      who: "For hall owners and the nights they host",
      ritual:
        "A client's guests meet your hall by name — its photo, its shape, their seats — while you watch the night from your side.",
      optIns:
        "Each client night chooses its own combination: seating, meals and the door, or a simple confirmation.",
      shortJourney: "See a hall night → your halls remembered → each client night in one tap",
      steps: [
        { title: "Open a night in your hall", what: "What a client's guests see: your hall, their seats, their card at the door." },
        { title: "Your halls, remembered", what: "Each hall keeps its setup, its photo and its past nights — nothing rebuilt from zero." },
        { title: "Every client night in one tap", what: "Start the night from the hall itself; the client's name stays private to you." },
      ],
    },
    ar: {
      previewLabel: "افتح ليلة في قاعة",
      afterLook: "بعد ما تتفرج، افتح قاعاتك",
      who: "لأصحاب القاعات والليالي اللي بيستضيفوها",
      ritual:
        "ضيوف العميل يقابلوا قاعتك باسمها — صورتها وشكلها ومقاعدهم — وانت شايف الليلة من ناحيتك.",
      optIns:
        "كل ليلة عميل تختار تركيبتها: مقاعد ووجبات وباب، أو تأكيد بسيط.",
      shortJourney: "شوف ليلة في قاعة ← قاعاتك محفوظة ← ليلة كل عميل بضغطة واحدة",
      steps: [
        { title: "افتح ليلة في قاعتك", what: "اللي ضيوف العميل هيشوفوه: قاعتك ومقاعدهم وبطاقتهم عند الباب." },
        { title: "قاعاتك محفوظة", what: "كل قاعة محتفظة بتجهيزها وصورتها ولياليها اللي فاتت — مفيش حاجة بتتبني من الصفر." },
        { title: "ليلة كل عميل بضغطة واحدة", what: "ابدأ الليلة من القاعة نفسها؛ واسم العميل يفضل خاص بيك." },
      ],
    },
  },
};

export function worldJourney(key: SampleKey, lang: Lang): WorldJourney {
  return JOURNEYS[key][lang];
}
