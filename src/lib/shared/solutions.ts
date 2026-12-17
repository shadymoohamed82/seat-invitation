/**
 * Solution pages — pure leaf (agentic3-c).
 *
 * One discoverable page per persona world (weddings, companies,
 * conferences, venues) plus a quiet index, so a searcher or an
 * AI answer lands in their own world instead of the generic
 * landing. Copy lives here, page-local, NOT in the i18n
 * dictionaries: the dictionaries are at their shrink-only caps
 * (en 3485 / ar 3317 lines, eng-file-size-ratchet) and the
 * language-purity suite scans the dictionaries — this module is
 * held to the same purity rule by tests/agentic3-c-solutions
 * (EN carries no Arabic, AR carries no Latin beyond the allowed
 * QR code format; "3D" is spelled out in Arabic for that reason).
 *
 * Truth rules, same as the landing: every capability named here
 * is a real, independent opt-in (persona-true defaults); nothing
 * is forced; no price, rating, testimonial, client or address is
 * claimed anywhere. Egyptian local relevance is stated as who
 * the product serves and the two languages it serves them in —
 * never a fake office, phone or review. Sending is always the
 * organizer's own tap; no automatic sending is implied.
 */
import type { Lang } from "../i18n-core";
import type { PersonaId } from "./persona-front-door";
import type { WorldKey } from "./occasion-worlds";
import type { SampleKey } from "./template-sample";

export type SolutionSlug = "weddings" | "companies" | "conferences" | "venues";

export interface SolutionSection {
  heading: string;
  body: string;
}

export interface SolutionFaq {
  q: string;
  a: string;
}

export interface SolutionCopy {
  eyebrow: string;
  /** The one distinct element: the page's single <h1>. */
  title: string;
  metaTitle: string;
  metaDescription: string;
  intro: string;
  /** The one gold next step. */
  cta: string;
  sections: SolutionSection[];
  stepsTitle: string;
  steps: string[];
  faqTitle: string;
  faq: SolutionFaq[];
  localNote: string;
}

export interface Solution {
  slug: SolutionSlug;
  path: string;
  persona: PersonaId;
  world: WorldKey;
  sample: SampleKey;
  /** Where the one gold next step leads. */
  ctaHref: string;
  copy: Record<Lang, SolutionCopy>;
}

export const SOLUTION_SLUGS: SolutionSlug[] = [
  "weddings",
  "companies",
  "conferences",
  "venues",
];

export function isSolutionSlug(value: string): value is SolutionSlug {
  return (SOLUTION_SLUGS as string[]).includes(value);
}

/** Shared chrome labels for the solution pages, both languages. */
export const SOLUTIONS_CHROME: Record<
  Lang,
  {
    home: string;
    solutions: string;
    otherWorlds: string;
    sample: string;
    egyptOccasions: string;
  }
> = {
  en: {
    home: "Home",
    solutions: "Solutions",
    otherWorlds: "Planning something else?",
    sample: "See the sample",
    egyptOccasions: "Occasions in Egypt",
  },
  ar: {
    home: "الرئيسية",
    solutions: "الحلول",
    otherWorlds: "بتخطط لحاجة تانية؟",
    sample: "شوف النموذج",
    egyptOccasions: "مناسبات في مصر",
  },
};

export const SOLUTIONS_INDEX: Record<
  Lang,
  { title: string; metaTitle: string; metaDescription: string; intro: string }
> = {
  en: {
    title: "One platform, four kinds of night",
    metaTitle: "Event invitation solutions for weddings, companies, conferences and venues",
    metaDescription:
      "Digital invitations, replies, seating and door check-in for weddings, company dinners, conferences and halls in Egypt — in Arabic and English, with nothing forced.",
    intro:
      "Pick the night you are planning. Each world starts from the way that night really works, and every extra — a hall, seating, meals, a door check — stays your choice.",
  },
  ar: {
    title: "منصة واحدة، وأربع ليالٍ مختلفة",
    metaTitle: "حلول دعوات للفرح والشركات والمؤتمرات والقاعات",
    metaDescription:
      "دعوات إلكترونية وردود ومقاعد واستقبال عند الباب للأفراح وعشاء الشركات والمؤتمرات والقاعات في مصر — بالعربي والإنجليزي، ومن غير أي حاجة مفروضة.",
    intro:
      "اختار الليلة اللي بتخطط لها. كل عالم بيبدأ من الطريقة اللي الليلة دي بتحصل بيها فعلاً، وكل إضافة — قاعة أو مقاعد أو وجبات أو استقبال عند الباب — بتفضل اختيارك.",
  },
};

const WEDDINGS: Solution = {
  slug: "weddings",
  path: "/solutions/weddings",
  persona: "weddings",
  world: "wedding",
  sample: "wedding",
  ctaHref: "/templates?persona=weddings",
  copy: {
    en: {
      eyebrow: "Weddings",
      title: "A digital wedding invitation, made for your night",
      metaTitle: "Digital wedding invitations with replies and seating",
      metaDescription:
        "A digital wedding invitation for couples in Egypt: one link for every guest, simple replies you can count, and your hall, seating and meals only if you want them. In Arabic and English.",
      intro:
        "Your names, your photos, your story — one link you send to everyone you love. Guests open it, smile, and reply in seconds. Nothing to install, no account for them, and nothing to show at the door unless you choose otherwise.",
      cta: "Start with the wedding template",
      sections: [
        {
          heading: "One link for all your guests",
          body: "A wedding is one celebration, so it is one link — send it yourself to family and friends, and every guest sees the same beautiful invitation with your date, your place and the way there. Private links per household stay available if you prefer them.",
        },
        {
          heading: "Replies you can actually count",
          body: "Guests confirm or decline with one honest tap, and you watch the numbers settle — who is coming, who cannot, and who has not replied yet — without chasing screenshots and voice notes.",
        },
        {
          heading: "Your hall, only if you want it",
          body: "Confirmation only is a complete wedding here. If you would love guests to see the hall first, add its shape and a 3D view; add seat picking or meal choices only when they serve your night. An option you leave off leaves no trace on the invitation.",
        },
      ],
      stepsTitle: "How it works",
      steps: [
        "Start from the wedding template and make it yours — names, photos, date and place.",
        "Send the one link yourself, the way you already talk to your guests.",
        "Watch replies arrive, and add a hall, seating or meals only if you want them.",
      ],
      faqTitle: "Questions couples ask",
      faq: [
        {
          q: "Do our guests need an account or an app?",
          a: "No. Guests open the link, read the invitation and reply. There is nothing to install and no account to create.",
        },
        {
          q: "Do guests need a code at the door?",
          a: "Only if you choose a door check. The wedding default is a simple confirmation — your guests are family, not tickets — and a QR door stays available as your choice.",
        },
        {
          q: "Can the invitation be in Arabic and English?",
          a: "Yes. The whole invitation works in Arabic and in English, so both families read it in their own language.",
        },
        {
          q: "Is seating required?",
          a: "No. Seating, meals and the hall view are independent choices. Many couples run confirmation only, and that is a complete wedding here.",
        },
        {
          q: "Can men's and women's halls stay separate?",
          a: "Yes, when your celebration is arranged that way. Each hall keeps its own name, guests and door team, and a guest who arrives at the other hall is guided to the right one.",
        },
      ],
      localNote:
        "Made for weddings in Egypt, in Arabic and English — from the katb kitab to the wedding night, each occasion keeps its own shape.",
    },
    ar: {
      eyebrow: "الأفراح",
      title: "دعوة فرح إلكترونية على قد ليلتكم",
      metaTitle: "دعوة فرح إلكترونية بالردود والمقاعد",
      metaDescription:
        "دعوة فرح إلكترونية للعرسان في مصر: لينك واحد لكل الضيوف، وردود بسيطة تتعدّ، وقاعتكم والمقاعد والوجبات بس لو حابين. بالعربي والإنجليزي.",
      intro:
        "أسماؤكم وصوركم وحكايتكم — لينك واحد تبعتوه لكل اللي بتحبوهم. الضيوف يفتحوه ويبتسموا ويردّوا في ثواني. من غير تثبيت، ومن غير حساب لهم، ومن غير أي حاجة تتوري عند الباب إلا لو اخترتم غير كده.",
      cta: "ابدأ من قالب الفرح",
      sections: [
        {
          heading: "لينك واحد لكل ضيوفكم",
          body: "الفرح احتفال واحد، فهو لينك واحد — ابعتوه بنفسكم للأهل والأصحاب، وكل ضيف يشوف نفس الدعوة الجميلة بميعادكم ومكانكم وطريق الوصول. ولو تفضّلوا لينكات خاصة لكل أسرة، فهي موجودة كاختيار.",
        },
        {
          heading: "ردود تتعدّ فعلاً",
          body: "الضيوف يؤكدوا أو يعتذروا بضغطة صادقة واحدة، وانتم شايفين الأعداد بتستقر — مين جاي، ومين مش هيقدر، ومين لسه ما ردّش — من غير مطاردة لقطات شاشة ورسائل صوتية.",
        },
        {
          heading: "قاعتكم، بس لو حابين",
          body: "التأكيد بس فرح كامل هنا. ولو حابين الضيوف يشوفوا القاعة الأول، ضيفوا شكلها وعرضاً ثلاثي الأبعاد؛ وضيفوا اختيار المقاعد أو الوجبات بس لما يخدموا ليلتكم. الاختيار اللي تسيبوه مقفول ما يسيبش أي أثر على الدعوة.",
        },
      ],
      stepsTitle: "بيشتغل إزاي؟",
      steps: [
        "ابدأوا من قالب الفرح وخلوه بتاعكم — الأسماء والصور والميعاد والمكان.",
        "ابعتوا اللينك الواحد بنفسكم، بنفس الطريقة اللي بتكلموا بيها ضيوفكم.",
        "شوفوا الردود وهي بتوصل، وضيفوا قاعة أو مقاعد أو وجبات بس لو حابين.",
      ],
      faqTitle: "أسئلة العرسان",
      faq: [
        {
          q: "ضيوفنا محتاجين حساب أو تطبيق؟",
          a: "لا. الضيوف يفتحوا اللينك ويقروا الدعوة ويردّوا. مفيش حاجة تتثبت ولا حساب يتعمل.",
        },
        {
          q: "الضيوف محتاجين رمز عند الباب؟",
          a: "بس لو اخترتم استقبالاً عند الباب. الأصل في الفرح تأكيد بسيط — ضيوفكم أهل، مش تذاكر — وباب رمز QR يفضل موجوداً كاختياركم.",
        },
        {
          q: "الدعوة ممكن تبقى بالعربي والإنجليزي؟",
          a: "أيوه. الدعوة كلها بتشتغل بالعربي وبالإنجليزي، فالعيلتين يقروها بلغتهم.",
        },
        {
          q: "المقاعد إجبارية؟",
          a: "لا. المقاعد والوجبات وعرض القاعة اختيارات مستقلة. عرسان كتير بيشتغلوا بالتأكيد بس، وده فرح كامل هنا.",
        },
        {
          q: "ممكن قاعة الرجال وقاعة النساء يفضلوا منفصلين؟",
          a: "أيوه، لو احتفالكم مترتب كده. كل قاعة لها اسمها وضيوفها وفريق بابها، والضيف اللي يوصل للقاعة التانية يتوجه للصح.",
        },
      ],
      localNote:
        "معمول لأفراح مصر، بالعربي والإنجليزي — من كتب الكتاب لليلة الفرح، وكل مناسبة لها شكلها.",
    },
  },
};

const COMPANIES: Solution = {
  slug: "companies",
  path: "/solutions/companies",
  persona: "companies",
  world: "annual-dinner",
  sample: "annual-dinner",
  ctaHref: "/templates?persona=companies",
  copy: {
    en: {
      eyebrow: "Companies",
      title: "The annual dinner, seated before the night begins",
      metaTitle: "Company annual dinner invitations, seating and door check-in",
      metaDescription:
        "Company event invitations in Egypt: every employee invited by name, seats and meals chosen in seconds, live counts for your team, and a calm QR door. In Arabic and English.",
      intro:
        "Every guest is invited by name, chooses their seat in seconds, and arrives to a door that already knows them. You watch the hall fill up live instead of reconciling spreadsheets on the night.",
      cta: "Start with the annual dinner template",
      sections: [
        {
          heading: "Every guest invited by name",
          body: "Paste your guest list and each person receives their own invitation link. Replies, seats and meals belong to a named guest, so your numbers are always about real people — never a shared link anyone could forward.",
        },
        {
          heading: "Seats and meals, counted live",
          body: "Guests pick their seat on the real shape of your hall and choose their meal as they confirm. The kitchen gets exact meal counts, and you see confirmed, declined and still-to-reply at a glance.",
        },
        {
          heading: "A door that knows who arrived",
          body: "Your door team scans each guest's card or finds their name, and arrivals are counted as the night runs. No printed lists going stale, no queue arguing with a spreadsheet.",
        },
      ],
      stepsTitle: "How it works",
      steps: [
        "Start from the annual dinner template and set your hall, tables and meals.",
        "Add your guest list and send each person their own link yourself.",
        "Watch seats and replies settle live, then welcome guests at the door by scan or name.",
      ],
      faqTitle: "Questions organizers ask",
      faq: [
        {
          q: "Do employees need an account?",
          a: "No. Each guest opens their own link, confirms, and picks a seat and meal. Accounts belong to organizers, never to guests.",
        },
        {
          q: "Can guests choose their own seats?",
          a: "Yes — that is the heart of the annual dinner here. Guests pick on the live shape of the hall, and a seat is kept for them while they confirm.",
        },
        {
          q: "Does it work in Arabic and English?",
          a: "Yes. Invitations and counts work in both languages, so a mixed team reads everything in its own language.",
        },
        {
          q: "Who sends the invitations?",
          a: "You do. Nothing is ever sent automatically; you send each link yourself through the channels your team already uses.",
        },
      ],
      localNote:
        "Built for company nights in Egypt, in Arabic and English — annual dinners, celebrations and team gatherings of every size your hall holds.",
    },
    ar: {
      eyebrow: "الشركات",
      title: "عشاء الشركة السنوي، مقاعده محسومة قبل الليلة",
      metaTitle: "دعوات عشاء الشركات السنوي والمقاعد والاستقبال عند الباب",
      metaDescription:
        "دعوات فعاليات الشركات في مصر: كل موظف مدعو باسمه، والمقاعد والوجبات تُختار في ثوانٍ، وأعداد حية لفريقكم، وباب هادئ برمز QR. بالعربي والإنجليزي.",
      intro:
        "كل ضيف مدعو باسمه، يختار مقعده في ثوانٍ، ويوصل لباب يعرفه أصلاً. وانتم شايفين القاعة وهي بتتملي مباشرة، بدل ما تراجعوا جداول في قلب الليلة.",
      cta: "ابدأ من قالب العشاء السنوي",
      sections: [
        {
          heading: "كل ضيف مدعو باسمه",
          body: "الصقوا قائمة الضيوف وكل شخص يوصله لينك دعوته الخاص. الردود والمقاعد والوجبات مرتبطة بضيف معروف بالاسم، فأعدادكم دايماً عن ناس حقيقيين — مش لينك مشترك أي حد يقدر يبعته لغيره.",
        },
        {
          heading: "المقاعد والوجبات، بتتعدّ مباشرة",
          body: "الضيوف يختاروا مقعدهم على شكل قاعتكم الحقيقي ويختاروا وجبتهم وهم بيأكدوا. المطبخ ياخد أعداد وجبات دقيقة، وانتم شايفين المؤكد والمعتذر واللي لسه ما ردّش في نظرة واحدة.",
        },
        {
          heading: "باب يعرف مين وصل",
          body: "فريق الباب يمسح بطاقة كل ضيف أو يلاقي اسمه، والوصول بيتعدّ والليلة شغالة. من غير قوائم مطبوعة بتقدم، ومن غير طابور بيتناقش مع جدول.",
        },
      ],
      stepsTitle: "بيشتغل إزاي؟",
      steps: [
        "ابدأوا من قالب العشاء السنوي وظبطوا قاعتكم وطاولاتكم ووجباتكم.",
        "ضيفوا قائمة الضيوف وابعتوا لكل شخص لينكه بنفسكم.",
        "شوفوا المقاعد والردود وهي بتستقر مباشرة، وبعدين استقبلوا الضيوف عند الباب بالمسح أو بالاسم.",
      ],
      faqTitle: "أسئلة المنظمين",
      faq: [
        {
          q: "الموظفين محتاجين حساب؟",
          a: "لا. كل ضيف يفتح لينكه ويأكد ويختار مقعده ووجبته. الحسابات للمنظمين، مش للضيوف أبداً.",
        },
        {
          q: "الضيوف يقدروا يختاروا مقاعدهم بنفسهم؟",
          a: "أيوه — ده قلب العشاء السنوي هنا. الضيوف يختاروا على شكل القاعة الحي، والمقعد يتحفظ لهم وهم بيأكدوا.",
        },
        {
          q: "بيشتغل بالعربي والإنجليزي؟",
          a: "أيوه. الدعوات والأعداد بتشتغل باللغتين، فالفريق المختلط يقرأ كل حاجة بلغته.",
        },
        {
          q: "مين بيبعت الدعوات؟",
          a: "انتم. مفيش حاجة بتتبعت تلقائياً أبداً؛ تبعتوا كل لينك بنفسكم من القنوات اللي فريقكم بيستخدمها أصلاً.",
        },
      ],
      localNote:
        "معمول لليالي الشركات في مصر، بالعربي والإنجليزي — العشاء السنوي والاحتفالات وتجمعات الفريق بكل حجم تستوعبه قاعتكم.",
    },
  },
};

const CONFERENCES: Solution = {
  slug: "conferences",
  path: "/solutions/conferences",
  persona: "conferences",
  world: "conference",
  sample: "conference",
  ctaHref: "/templates?persona=conferences",
  copy: {
    en: {
      eyebrow: "Conferences",
      title: "A conference welcome that keeps up with the door",
      metaTitle: "Conference invitations, replies and door check-in",
      metaDescription:
        "Conference invitations in Egypt: every attendee invited by name, replies counted live, and fast door check-in by scan or name for your team. In Arabic and English.",
      intro:
        "Attendees are invited by name, reply in seconds, and walk through a door that counts them as they arrive. Your team reads one calm set of numbers while the hall fills.",
      cta: "Start with the conference template",
      sections: [
        {
          heading: "Attendees, invited by name",
          body: "Each attendee gets an invitation of their own — no account, no app, nothing to install. Their reply belongs to their name, so confirmed means a real person is coming.",
        },
        {
          heading: "Replies your team can read",
          body: "Confirmed, declined and still-to-reply stay counted live, so catering, badges and room setup are planned from numbers, not guesses, right up to the morning of the event.",
        },
        {
          heading: "A door that keeps up",
          body: "Scan an attendee's card or find their name; everyone who arrives is counted, even when the venue connection is weak. The queue moves, and your arrival numbers stay true.",
        },
      ],
      stepsTitle: "How it works",
      steps: [
        "Start from the conference template and add your programme and place.",
        "Add your attendee list and send each person their own link yourself.",
        "Watch replies settle, then check attendees in at the door by scan or name.",
      ],
      faqTitle: "Questions organizers ask",
      faq: [
        {
          q: "Do attendees need to register an account?",
          a: "No. Attendees open their link and reply. Accounts belong to organizers and their team, never to attendees.",
        },
        {
          q: "Can we check people in without a connection?",
          a: "Yes. Door check-in keeps counting arrivals when the venue connection drops, and the numbers reconcile when it returns.",
        },
        {
          q: "Does it work in Arabic and English?",
          a: "Yes. Attendee invitations and your team's counts work in both languages, with full right-to-left Arabic.",
        },
        {
          q: "Is seating part of a conference here?",
          a: "Only if you want it. A conference can run invitation, replies and door alone, and add a room view or seating when the format needs it.",
        },
      ],
      localNote:
        "Made for conferences and professional gatherings in Egypt, in Arabic and English — from a single hall to a full day of sessions.",
    },
    ar: {
      eyebrow: "المؤتمرات",
      title: "استقبال مؤتمر يواكب زحمة الباب",
      metaTitle: "دعوات المؤتمرات والردود والاستقبال عند الباب",
      metaDescription:
        "دعوات المؤتمرات في مصر: كل حاضر مدعو باسمه، والردود بتتعدّ مباشرة، واستقبال سريع عند الباب بالمسح أو بالاسم لفريقكم. بالعربي والإنجليزي.",
      intro:
        "الحضور مدعوون بالاسم، يردّوا في ثوانٍ، ويدخلوا من باب يعدّهم وهم واصلين. وفريقكم يقرأ مجموعة أعداد واحدة هادية والقاعة بتتملي.",
      cta: "ابدأ من قالب المؤتمر",
      sections: [
        {
          heading: "الحضور، مدعوون بالاسم",
          body: "كل حاضر توصله دعوته الخاصة — من غير حساب، ومن غير تطبيق، ومن غير أي تثبيت. ردّه مرتبط باسمه، فالتأكيد معناه شخص حقيقي جاي.",
        },
        {
          heading: "ردود فريقكم يقدر يقراها",
          body: "المؤكد والمعتذر واللي لسه ما ردّش بيتعدّوا مباشرة، فالضيافة والبطاقات وتجهيز القاعة تتخطط من أعداد، مش تخمين، لحد صباح يوم الفعالية.",
        },
        {
          heading: "باب يواكب الزحمة",
          body: "امسحوا بطاقة الحاضر أو لاقوا اسمه؛ وكل اللي يوصل بيتعدّ، حتى لو اتصال المكان ضعيف. الطابور يمشي، وأعداد الوصول تفضل صح.",
        },
      ],
      stepsTitle: "بيشتغل إزاي؟",
      steps: [
        "ابدأوا من قالب المؤتمر وضيفوا برنامجكم ومكانكم.",
        "ضيفوا قائمة الحضور وابعتوا لكل شخص لينكه بنفسكم.",
        "شوفوا الردود وهي بتستقر، وبعدين استقبلوا الحضور عند الباب بالمسح أو بالاسم.",
      ],
      faqTitle: "أسئلة المنظمين",
      faq: [
        {
          q: "الحضور محتاجين يسجلوا حساب؟",
          a: "لا. الحضور يفتحوا لينكهم ويردّوا. الحسابات للمنظمين وفريقهم، مش للحضور أبداً.",
        },
        {
          q: "نقدر نستقبل الناس من غير اتصال؟",
          a: "أيوه. الاستقبال عند الباب يفضل يعدّ الوصول لو اتصال المكان وقع، والأعداد تتظبط لما الاتصال يرجع.",
        },
        {
          q: "بيشتغل بالعربي والإنجليزي؟",
          a: "أيوه. دعوات الحضور وأعداد فريقكم بتشتغل باللغتين، وبعربي كامل من اليمين لليسار.",
        },
        {
          q: "المقاعد جزء من المؤتمر هنا؟",
          a: "بس لو حابين. المؤتمر ممكن يشتغل بالدعوة والردود والباب بس، ويضيف عرض القاعة أو المقاعد لما الشكل يحتاجها.",
        },
      ],
      localNote:
        "معمول للمؤتمرات والتجمعات المهنية في مصر، بالعربي والإنجليزي — من قاعة واحدة ليوم كامل من الجلسات.",
    },
  },
};

const VENUES: Solution = {
  slug: "venues",
  path: "/solutions/venues",
  persona: "halls",
  world: "halls",
  sample: "halls",
  ctaHref: "/home#my-halls",
  copy: {
    en: {
      eyebrow: "Halls & venues",
      title: "Your hall, remembered for every client night",
      metaTitle: "For wedding halls and venues: halls, setups and client nights",
      metaDescription:
        "For hall and venue owners in Egypt: your halls, setups and past nights in one account, each client event started in one tap, guests who can see the hall before the night. In Arabic and English.",
      intro:
        "Your halls, their setups, their photos and their past nights live in one account — so every client night starts from what your hall already is, not from a blank page and a phone full of screenshots.",
      cta: "Open my halls",
      sections: [
        {
          heading: "Your halls, remembered",
          body: "Each hall keeps its shape, its setup and its past nights. A returning client, a familiar layout, last season's arrangement — remembered in your account, never rebuilt from zero.",
        },
        {
          heading: "Every client night in one tap",
          body: "Start the night from the hall itself, with that client's own combination: confirmation only for one couple, hall view and seating for another, a checked door for a company. Each night is shaped to its client, never forced into one bundle.",
        },
        {
          heading: "Guests who arrive already knowing the room",
          body: "When a client wants it, guests see the hall's shape and a 3D view before the night, pick seats on the real layout, and are welcomed at the door by scan or name — while you read the counts as the room fills.",
        },
      ],
      stepsTitle: "How it works",
      steps: [
        "Add your halls once — their shape, setup and photo.",
        "Start each client night from its hall, in that client's own combination.",
        "Guests reply, see the room if the client wishes, and arrive to a calm door.",
      ],
      faqTitle: "Questions hall owners ask",
      faq: [
        {
          q: "Can guests see our hall before the night?",
          a: "Yes, when the client chooses it. Guests can view the hall's shape and a 3D view from their invitation, so the room feels familiar before they arrive.",
        },
        {
          q: "Does every client night need seating?",
          a: "No. One client may want confirmation only, another hall view without seating, another the full night with seats, meals and a door check. Each combination is first-class.",
        },
        {
          q: "Does it work in Arabic and English?",
          a: "Yes. Your account, your halls and your clients' invitations all work in both languages.",
        },
        {
          q: "Who sends the invitations?",
          a: "The organizer sends their links themselves. Nothing is sent automatically, and your clients' guest lists stay theirs.",
        },
      ],
      localNote:
        "Built for wedding halls and venues in Egypt, in Arabic and English — one account for every hall you run and every night it hosts.",
    },
    ar: {
      eyebrow: "القاعات والأماكن",
      title: "قاعتكم، محفوظة لكل ليلة عميل",
      metaTitle: "لأصحاب قاعات الأفراح والأماكن: القاعات والتجهيزات وليالي العملاء",
      metaDescription:
        "لأصحاب القاعات والأماكن في مصر: قاعاتكم وتجهيزاتها ولياليها اللي فاتت في حساب واحد، وكل فعالية عميل تبدأ بضغطة واحدة، وضيوف يشوفوا القاعة قبل الليلة. بالعربي والإنجليزي.",
      intro:
        "قاعاتكم وتجهيزاتها وصورها ولياليها اللي فاتت عايشة في حساب واحد — فكل ليلة عميل تبدأ من اللي قاعتكم عليه أصلاً، مش من صفحة فاضية وتليفون مليان لقطات شاشة.",
      cta: "افتح قاعاتي",
      sections: [
        {
          heading: "قاعاتكم، محفوظة",
          body: "كل قاعة تحتفظ بشكلها وتجهيزها ولياليها اللي فاتت. عميل راجع، أو ترتيب مألوف، أو تجهيز الموسم اللي فات — محفوظ في حسابكم، ومش بيتبني من الصفر أبداً.",
        },
        {
          heading: "كل ليلة عميل بضغطة واحدة",
          body: "ابدأوا الليلة من القاعة نفسها، بتركيبة العميل ده بالذات: تأكيد بس لعرسان، وعرض قاعة ومقاعد لغيرهم، وباب باستقبال لشركة. كل ليلة على شكل عميلها، ومش مفروضة في حزمة واحدة أبداً.",
        },
        {
          heading: "ضيوف يوصلوا وهم عارفين القاعة",
          body: "لما العميل يحب، الضيوف يشوفوا شكل القاعة وعرضاً ثلاثي الأبعاد قبل الليلة، ويختاروا مقاعدهم على الترتيب الحقيقي، ويُستقبلوا عند الباب بالمسح أو بالاسم — وانتم بتقروا الأعداد والقاعة بتتملي.",
        },
      ],
      stepsTitle: "بيشتغل إزاي؟",
      steps: [
        "ضيفوا قاعاتكم مرة واحدة — شكلها وتجهيزها وصورتها.",
        "ابدأوا كل ليلة عميل من قاعتها، بتركيبة العميل ده بالذات.",
        "الضيوف يردّوا، ويشوفوا القاعة لو العميل حابب، ويوصلوا لباب هادئ.",
      ],
      faqTitle: "أسئلة أصحاب القاعات",
      faq: [
        {
          q: "الضيوف يقدروا يشوفوا قاعتنا قبل الليلة؟",
          a: "أيوه، لما العميل يختار كده. الضيوف يقدروا يشوفوا شكل القاعة وعرضاً ثلاثي الأبعاد من دعوتهم، فالقاعة تبقى مألوفة قبل ما يوصلوا.",
        },
        {
          q: "كل ليلة عميل محتاجة مقاعد؟",
          a: "لا. عميل ممكن يحب التأكيد بس، وغيره عرض القاعة من غير مقاعد، وغيره الليلة الكاملة بمقاعد ووجبات واستقبال عند الباب. كل تركيبة درجة أولى.",
        },
        {
          q: "بيشتغل بالعربي والإنجليزي؟",
          a: "أيوه. حسابكم وقاعاتكم ودعوات عملائكم كلها بتشتغل باللغتين.",
        },
        {
          q: "مين بيبعت الدعوات؟",
          a: "المنظم بيبعت لينكاته بنفسه. مفيش حاجة بتتبعت تلقائياً، وقوائم ضيوف عملائكم بتفضل بتاعتهم.",
        },
      ],
      localNote:
        "معمول لقاعات الأفراح والأماكن في مصر، بالعربي والإنجليزي — حساب واحد لكل قاعة بتشغلوها وكل ليلة تستضيفها.",
    },
  },
};

export const SOLUTIONS: Record<SolutionSlug, Solution> = {
  weddings: WEDDINGS,
  companies: COMPANIES,
  conferences: CONFERENCES,
  venues: VENUES,
};

export function solutionPath(slug: SolutionSlug): string {
  return SOLUTIONS[slug].path;
}
