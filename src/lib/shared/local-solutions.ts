/**
 * Egyptian local solution pages — pure leaf (agentic5-c).
 *
 * The four persona worlds (solutions.ts) answer "what kind of
 * organizer am I?". An Egyptian couple searching in Arabic asks a
 * narrower question — دعوة خطوبة، دعوة كتب كتاب، دعوة حنة — and
 * each of those nights is its own world here already (own starter,
 * own sample, own photo, own occasion shape), so each gets its
 * own discoverable page under /solutions/egypt/: engagement,
 * katb kitab and henna. No city pages: the product serves Egypt
 * from the web and keeps no office in any city, so a page per
 * city would claim a presence that does not exist. Local means
 * the occasions, the language and the way the night really runs
 * — one link the couple sends themselves, confirmation first,
 * hall/seating/meals/QR only as independent choices.
 *
 * Copy lives here, page-local, for the same reason as
 * solutions.ts: the i18n dictionaries sit at their exact caps
 * (en 3485 / ar 3317) and must not move for marketing copy.
 * tests/agentic5-c-local-seo holds this module to the same
 * EN/AR purity rule (EN no Arabic script; AR no Latin beyond
 * the QR code format) and the same truth rules: no price,
 * rating, testimonial, client, address or phone anywhere.
 */
import type { Lang } from "../i18n-core";
import type { WorldKey } from "./occasion-worlds";
import type { SolutionCopy } from "./solutions";
import type { SampleKey } from "./template-sample";

export type LocalSolutionSlug = "engagement" | "katb-kitab" | "henna";

export interface LocalSolution {
  slug: LocalSolutionSlug;
  path: string;
  /** Own photo band / atmosphere world — never another occasion's room. */
  persona: LocalSolutionSlug;
  world: WorldKey;
  sample: SampleKey;
  /** The one gold next step: creation with this occasion's starter. */
  ctaHref: string;
  copy: Record<Lang, SolutionCopy>;
}

export const LOCAL_SOLUTION_SLUGS: LocalSolutionSlug[] = [
  "engagement",
  "katb-kitab",
  "henna",
];

export function isLocalSolutionSlug(value: string): value is LocalSolutionSlug {
  return (LOCAL_SOLUTION_SLUGS as string[]).includes(value);
}

export const EGYPT_OCCASIONS_PATH = "/solutions/egypt";

/** The quiet index of the three Egyptian couple occasions. */
export const EGYPT_OCCASIONS_INDEX: Record<
  Lang,
  { title: string; metaTitle: string; metaDescription: string; intro: string }
> = {
  en: {
    title: "Engagement, katb kitab and henna — each in its own shape",
    metaTitle: "Digital invitations for engagements, katb kitab and henna in Egypt",
    metaDescription:
      "Digital invitations in Egypt for the engagement, the katb kitab and the henna night: one link for every guest, replies you can count, in Arabic and English, with nothing forced.",
    intro:
      "Three nights on the way to the wedding, and none of them is a small wedding. Pick the night you are planning — each page starts from the way that night really happens.",
  },
  ar: {
    title: "الخطوبة وكتب الكتاب والحنة — كل ليلة على شكلها",
    metaTitle: "دعوات إلكترونية للخطوبة وكتب الكتاب والحنة في مصر",
    metaDescription:
      "دعوات إلكترونية في مصر للخطوبة وكتب الكتاب وليلة الحنة: لينك واحد لكل الضيوف، وردود تتعدّ، بالعربي والإنجليزي، ومن غير أي حاجة مفروضة.",
    intro:
      "ثلاث ليالٍ في الطريق للفرح، ولا واحدة فيهم فرح صغير. اختاروا الليلة اللي بتخططوا لها — كل صفحة بتبدأ من الطريقة اللي الليلة دي بتحصل بيها فعلاً.",
  },
};

const ENGAGEMENT: LocalSolution = {
  slug: "engagement",
  path: "/solutions/egypt/engagement",
  persona: "engagement",
  world: "engagement",
  sample: "engagement",
  ctaHref: "/events/new?template=builtin-engagement",
  copy: {
    en: {
      eyebrow: "Engagements in Egypt",
      title: "A digital engagement invitation for the first celebration",
      metaTitle: "Digital engagement invitations with replies in Egypt",
      metaDescription:
        "A digital engagement invitation for couples in Egypt: one link for both families, replies you can count before the night, and your hall or terrace only if you want it. In Arabic and English.",
      intro:
        "The rings, the two families meeting as one — one link you send to everyone, with your names, your date and your place. Guests reply in seconds, with nothing to install and no account to create.",
      cta: "Start with the engagement template",
      sections: [
        {
          heading: "One link for both families",
          body: "An engagement belongs to two families at once, so it is one invitation and one link — send it yourself to everyone, and both sides read the same date, place and way there. Private links per household stay available if you prefer them.",
        },
        {
          heading: "Know who is coming before the night",
          body: "Guests confirm or decline with one honest tap, and you watch the numbers settle while there is still time to plan chairs, food and photographs around real people instead of guesses.",
        },
        {
          heading: "As simple, or as dressed up, as your night",
          body: "Confirmation only is a complete engagement here. Add your hall's shape and a 3D view if guests would love to see the place first; add seating or meal choices only when they serve the night. What you leave off leaves no trace.",
        },
      ],
      stepsTitle: "How it works",
      steps: [
        "Start from the engagement template and make it yours — names, date and place.",
        "Send the one link yourself, the way you already talk to your families.",
        "Watch replies arrive, and add a hall view, seating or meals only if you want them.",
      ],
      faqTitle: "Questions couples ask",
      faq: [
        {
          q: "Do our guests need an account or an app?",
          a: "No. Guests open the link, read the invitation and reply. There is nothing to install and no account to create.",
        },
        {
          q: "Can the invitation be in Arabic and English?",
          a: "Yes. The whole invitation works in Arabic and in English, so both families read it in their own language.",
        },
        {
          q: "Do guests need a code at the door?",
          a: "Only if you choose a door check. The engagement default is a simple confirmation, and a QR door stays available as your choice.",
        },
        {
          q: "Is seating required?",
          a: "No. Seating, meals and the hall view are independent choices, and confirmation only is a complete engagement here.",
        },
      ],
      localNote:
        "Made for engagements in Egypt, in Arabic and English — the first of the celebration nights, in its own shape and not a smaller wedding.",
    },
    ar: {
      eyebrow: "الخطوبة في مصر",
      title: "دعوة خطوبة إلكترونية لأول احتفال",
      metaTitle: "دعوة خطوبة إلكترونية بالردود في مصر",
      metaDescription:
        "دعوة خطوبة إلكترونية للعرسان في مصر: لينك واحد للعيلتين، وردود تتعدّ قبل الليلة، وقاعتكم أو مكانكم بس لو حابين. بالعربي والإنجليزي.",
      intro:
        "الخواتم، والعيلتين بيقابلوا بعض كعيلة واحدة — لينك واحد تبعتوه للكل، بأسمائكم وميعادكم ومكانكم. الضيوف يردّوا في ثوانٍ، من غير تثبيت ومن غير حساب يتعمل.",
      cta: "ابدأ من قالب الخطوبة",
      sections: [
        {
          heading: "لينك واحد للعيلتين",
          body: "الخطوبة بتاعة عيلتين في نفس الوقت، فهي دعوة واحدة ولينك واحد — ابعتوه بنفسكم للكل، والطرفين يقروا نفس الميعاد والمكان وطريق الوصول. ولو تفضّلوا لينكات خاصة لكل أسرة، فهي موجودة كاختيار.",
        },
        {
          heading: "اعرفوا مين جاي قبل الليلة",
          body: "الضيوف يؤكدوا أو يعتذروا بضغطة صادقة واحدة، وانتم شايفين الأعداد بتستقر ولسه في وقت تخططوا الكراسي والأكل والصور حوالين ناس حقيقيين، مش تخمين.",
        },
        {
          heading: "بسيطة أو متزينة، على قد ليلتكم",
          body: "التأكيد بس خطوبة كاملة هنا. ضيفوا شكل قاعتكم وعرضاً ثلاثي الأبعاد لو الضيوف يحبوا يشوفوا المكان الأول؛ وضيفوا المقاعد أو الوجبات بس لما يخدموا الليلة. اللي تسيبوه مقفول ما يسيبش أي أثر.",
        },
      ],
      stepsTitle: "بيشتغل إزاي؟",
      steps: [
        "ابدأوا من قالب الخطوبة وخلوه بتاعكم — الأسماء والميعاد والمكان.",
        "ابعتوا اللينك الواحد بنفسكم، بنفس الطريقة اللي بتكلموا بيها عائلاتكم.",
        "شوفوا الردود وهي بتوصل، وضيفوا عرض القاعة أو المقاعد أو الوجبات بس لو حابين.",
      ],
      faqTitle: "أسئلة العرسان",
      faq: [
        {
          q: "ضيوفنا محتاجين حساب أو تطبيق؟",
          a: "لا. الضيوف يفتحوا اللينك ويقروا الدعوة ويردّوا. مفيش حاجة تتثبت ولا حساب يتعمل.",
        },
        {
          q: "الدعوة ممكن تبقى بالعربي والإنجليزي؟",
          a: "أيوه. الدعوة كلها بتشتغل بالعربي وبالإنجليزي، فالعيلتين يقروها بلغتهم.",
        },
        {
          q: "الضيوف محتاجين رمز عند الباب؟",
          a: "بس لو اخترتم استقبالاً عند الباب. الأصل في الخطوبة تأكيد بسيط، وباب رمز QR يفضل موجوداً كاختياركم.",
        },
        {
          q: "المقاعد إجبارية؟",
          a: "لا. المقاعد والوجبات وعرض القاعة اختيارات مستقلة، والتأكيد بس خطوبة كاملة هنا.",
        },
      ],
      localNote:
        "معمول لخطوبات مصر، بالعربي والإنجليزي — أول ليالي الاحتفال، على شكلها هي، مش فرح أصغر.",
    },
  },
};

const KATB_KITAB: LocalSolution = {
  slug: "katb-kitab",
  path: "/solutions/egypt/katb-kitab",
  persona: "katb-kitab",
  world: "katb-kitab",
  sample: "katb-kitab",
  ctaHref: "/events/new?template=builtin-katb-kitab",
  copy: {
    en: {
      eyebrow: "Katb kitab in Egypt",
      title: "A quiet digital katb kitab invitation, with dignity first",
      metaTitle: "Digital katb kitab invitations with replies in Egypt",
      metaDescription:
        "A digital katb kitab invitation for couples in Egypt: the date, time and place stated clearly, one link for family, and replies you can count. In Arabic and English, nothing forced.",
      intro:
        "The contract, the witnesses, the family gathered close — one calm link with the date, the time and the place stated clearly, sent by you to the people who should be there.",
      cta: "Start with the katb kitab template",
      sections: [
        {
          heading: "Date, time and place, unmistakable",
          body: "A katb kitab often gathers family at a set hour in a mosque, a home or a hall. The invitation states when and where in plain words, with the way there, so nobody has to ask twice or arrive at the wrong door.",
        },
        {
          heading: "Replies the family can plan around",
          body: "Guests confirm or decline with one honest tap, and you know who is coming before the day — for chairs, for hospitality, and for the quiet arithmetic of a family occasion.",
        },
        {
          heading: "Quiet by default, dressed only if you wish",
          body: "Confirmation only is a complete katb kitab here, with no code to show and nothing theatrical. A hall view, seating or a door check can be added as separate choices when your arrangement needs them.",
        },
      ],
      stepsTitle: "How it works",
      steps: [
        "Start from the katb kitab template and set your names, date, time and place.",
        "Send the one link yourself to family and witnesses.",
        "Watch replies settle, and add a hall view or seating only if your arrangement needs it.",
      ],
      faqTitle: "Questions couples ask",
      faq: [
        {
          q: "Do our guests need an account or an app?",
          a: "No. Guests open the link, read the invitation and reply. There is nothing to install and no account to create.",
        },
        {
          q: "Can the invitation be in Arabic and English?",
          a: "Yes. The whole invitation works in Arabic and in English, with full right-to-left Arabic.",
        },
        {
          q: "Do guests need a code at the door?",
          a: "Only if you choose a door check. The katb kitab default is a simple confirmation — family arriving to a family occasion, not a ticket queue.",
        },
        {
          q: "Can men's and women's halls stay separate?",
          a: "Yes, when your celebration is arranged that way. Each hall keeps its own name, guests and door team, and a guest who arrives at the other hall is guided to the right one.",
        },
      ],
      localNote:
        "Made for katb kitab occasions in Egypt, in Arabic and English — quiet, clear and dignified, in its own shape between the engagement and the wedding night.",
    },
    ar: {
      eyebrow: "كتب الكتاب في مصر",
      title: "دعوة كتب كتاب إلكترونية هادية، الوقار أولاً",
      metaTitle: "دعوة كتب كتاب إلكترونية بالردود في مصر",
      metaDescription:
        "دعوة كتب كتاب إلكترونية للعرسان في مصر: الميعاد والساعة والمكان مكتوبين بوضوح، ولينك واحد للأهل، وردود تتعدّ. بالعربي والإنجليزي، ومن غير أي حاجة مفروضة.",
      intro:
        "العقد والشهود والأهل متجمعين قريب — لينك واحد هادئ بالميعاد والساعة والمكان مكتوبين بوضوح، تبعتوه بنفسكم للناس اللي لازم يكونوا موجودين.",
      cta: "ابدأ من قالب كتب الكتاب",
      sections: [
        {
          heading: "الميعاد والساعة والمكان، من غير لخبطة",
          body: "كتب الكتاب غالباً بيجمع الأهل في ساعة محددة في مسجد أو بيت أو قاعة. الدعوة بتكتب إمتى وفين بكلمات واضحة، ومعاها طريق الوصول، فمحدش يحتاج يسأل مرتين أو يوصل لباب غلط.",
        },
        {
          heading: "ردود الأهل يخططوا حواليها",
          body: "الضيوف يؤكدوا أو يعتذروا بضغطة صادقة واحدة، وانتم عارفين مين جاي قبل اليوم — عشان الكراسي والضيافة وحساب مناسبة عائلية بهدوء.",
        },
        {
          heading: "هادية بالأصل، وتتزين بس لو حابين",
          body: "التأكيد بس كتب كتاب كامل هنا، من غير رمز يتوري ومن غير أي استعراض. وعرض القاعة أو المقاعد أو الاستقبال عند الباب يقدروا يتضافوا كاختيارات منفصلة لما ترتيبكم يحتاجهم.",
        },
      ],
      stepsTitle: "بيشتغل إزاي؟",
      steps: [
        "ابدأوا من قالب كتب الكتاب وظبطوا أسماءكم والميعاد والساعة والمكان.",
        "ابعتوا اللينك الواحد بنفسكم للأهل والشهود.",
        "شوفوا الردود وهي بتستقر، وضيفوا عرض القاعة أو المقاعد بس لو ترتيبكم يحتاجهم.",
      ],
      faqTitle: "أسئلة العرسان",
      faq: [
        {
          q: "ضيوفنا محتاجين حساب أو تطبيق؟",
          a: "لا. الضيوف يفتحوا اللينك ويقروا الدعوة ويردّوا. مفيش حاجة تتثبت ولا حساب يتعمل.",
        },
        {
          q: "الدعوة ممكن تبقى بالعربي والإنجليزي؟",
          a: "أيوه. الدعوة كلها بتشتغل بالعربي وبالإنجليزي، وبعربي كامل من اليمين لليسار.",
        },
        {
          q: "الضيوف محتاجين رمز عند الباب؟",
          a: "بس لو اخترتم استقبالاً عند الباب. الأصل في كتب الكتاب تأكيد بسيط — أهل واصلين لمناسبة عائلية، مش طابور تذاكر.",
        },
        {
          q: "ممكن قاعة الرجال وقاعة النساء يفضلوا منفصلين؟",
          a: "أيوه، لو احتفالكم مترتب كده. كل قاعة لها اسمها وضيوفها وفريق بابها، والضيف اللي يوصل للقاعة التانية يتوجه للصح.",
        },
      ],
      localNote:
        "معمول لمناسبات كتب الكتاب في مصر، بالعربي والإنجليزي — هادئ وواضح ووقور، على شكله هو بين الخطوبة وليلة الفرح.",
    },
  },
};

const HENNA: LocalSolution = {
  slug: "henna",
  path: "/solutions/egypt/henna",
  persona: "henna",
  world: "henna",
  sample: "henna",
  ctaHref: "/events/new?template=builtin-henna",
  copy: {
    en: {
      eyebrow: "Henna nights in Egypt",
      title: "A digital henna invitation, as joyful as the night",
      metaTitle: "Digital henna night invitations with replies in Egypt",
      metaDescription:
        "A digital henna invitation for brides in Egypt: one link for the women celebrating with you, replies you can count, and your place and programme in Arabic and English. Nothing forced.",
      intro:
        "The bride, her women, the music and the colour — one link you send to everyone celebrating with you, with the date, the place and the shape of the night. Guests reply in seconds.",
      cta: "Start with the henna template",
      sections: [
        {
          heading: "One link for your night",
          body: "A henna night is gathered, not ticketed: one link, sent by you to family and friends, and every guest sees the same invitation with your date, your place and the way there.",
        },
        {
          heading: "Replies before the music starts",
          body: "Guests confirm or decline with one honest tap, so you know who is coming while there is still time to plan seating, food and the evening itself around real numbers.",
        },
        {
          heading: "Colour first, extras only if you want them",
          body: "Confirmation only is a complete henna night here. Add a hall view, seating or meal choices as separate choices when they serve your night; what you leave off leaves no trace on the invitation.",
        },
      ],
      stepsTitle: "How it works",
      steps: [
        "Start from the henna template and make it yours — names, date and place.",
        "Send the one link yourself to the women celebrating with you.",
        "Watch replies arrive, and add seating or meals only if you want them.",
      ],
      faqTitle: "Questions brides ask",
      faq: [
        {
          q: "Do our guests need an account or an app?",
          a: "No. Guests open the link, read the invitation and reply. There is nothing to install and no account to create.",
        },
        {
          q: "Can the invitation be in Arabic and English?",
          a: "Yes. The whole invitation works in Arabic and in English, so everyone reads it in her own language.",
        },
        {
          q: "Do guests need a code at the door?",
          a: "Only if you choose a door check. The henna default is a simple confirmation, and a QR door stays available as your choice.",
        },
        {
          q: "Is seating required?",
          a: "No. Seating, meals and the hall view are independent choices, and confirmation only is a complete henna night here.",
        },
      ],
      localNote:
        "Made for henna nights in Egypt, in Arabic and English — its own joyful shape on the way to the wedding, never a smaller copy of it.",
    },
    ar: {
      eyebrow: "ليالي الحنة في مصر",
      title: "دعوة حنة إلكترونية، فرحانة زي الليلة",
      metaTitle: "دعوة ليلة حنة إلكترونية بالردود في مصر",
      metaDescription:
        "دعوة حنة إلكترونية للعرايس في مصر: لينك واحد للستات اللي بيحتفلوا معاكم، وردود تتعدّ، ومكانكم وبرنامجكم بالعربي والإنجليزي. ومن غير أي حاجة مفروضة.",
      intro:
        "العروسة وستاتها والموسيقى والألوان — لينك واحد تبعتوه لكل اللي بيحتفلوا معاكم، بالميعاد والمكان وشكل الليلة. الضيوف يردّوا في ثوانٍ.",
      cta: "ابدأ من قالب الحنة",
      sections: [
        {
          heading: "لينك واحد لليلتكم",
          body: "ليلة الحنة بتتجمع، مش بتتذاكر: لينك واحد تبعتوه بنفسكم للأهل والأصحاب، وكل ضيفة تشوف نفس الدعوة بميعادكم ومكانكم وطريق الوصول.",
        },
        {
          heading: "الردود قبل ما الموسيقى تبدأ",
          body: "الضيوف يؤكدوا أو يعتذروا بضغطة صادقة واحدة، فتعرفوا مين جاي ولسه في وقت تخططوا المقاعد والأكل والليلة نفسها حوالين أعداد حقيقية.",
        },
        {
          heading: "الألوان أولاً، والإضافات بس لو حابين",
          body: "التأكيد بس ليلة حنة كاملة هنا. ضيفوا عرض القاعة أو المقاعد أو الوجبات كاختيارات منفصلة لما يخدموا ليلتكم؛ واللي تسيبوه مقفول ما يسيبش أي أثر على الدعوة.",
        },
      ],
      stepsTitle: "بيشتغل إزاي؟",
      steps: [
        "ابدأوا من قالب الحنة وخلوه بتاعكم — الأسماء والميعاد والمكان.",
        "ابعتوا اللينك الواحد بنفسكم للستات اللي بيحتفلوا معاكم.",
        "شوفوا الردود وهي بتوصل، وضيفوا المقاعد أو الوجبات بس لو حابين.",
      ],
      faqTitle: "أسئلة العرايس",
      faq: [
        {
          q: "ضيوفنا محتاجين حساب أو تطبيق؟",
          a: "لا. الضيوف يفتحوا اللينك ويقروا الدعوة ويردّوا. مفيش حاجة تتثبت ولا حساب يتعمل.",
        },
        {
          q: "الدعوة ممكن تبقى بالعربي والإنجليزي؟",
          a: "أيوه. الدعوة كلها بتشتغل بالعربي وبالإنجليزي، فكل واحدة تقراها بلغتها.",
        },
        {
          q: "الضيوف محتاجين رمز عند الباب؟",
          a: "بس لو اخترتم استقبالاً عند الباب. الأصل في الحنة تأكيد بسيط، وباب رمز QR يفضل موجوداً كاختياركم.",
        },
        {
          q: "المقاعد إجبارية؟",
          a: "لا. المقاعد والوجبات وعرض القاعة اختيارات مستقلة، والتأكيد بس ليلة حنة كاملة هنا.",
        },
      ],
      localNote:
        "معمول لليالي الحنة في مصر، بالعربي والإنجليزي — على شكلها الفرحان هي في الطريق للفرح، ومش نسخة أصغر منه أبداً.",
    },
  },
};

export const LOCAL_SOLUTIONS: Record<LocalSolutionSlug, LocalSolution> = {
  engagement: ENGAGEMENT,
  "katb-kitab": KATB_KITAB,
  henna: HENNA,
};
