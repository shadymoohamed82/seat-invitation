/**
 * Platform map — the one canonical answer to "where am I, who is
 * this for, and what do I do next?" (Shady, 2026-12-17: entering
 * the platform he could not tell who goes where or what he is
 * supposed to do; the words on the doors and the "worlds" talk
 * confused him).
 *
 * Rules this file enforces (docs/platform-map.md has the full map
 * and the research behind it — Microsoft Fluent 2, Azure portal,
 * GitHub Primer, studied, never copied):
 * - Three plain doors, named by who you are, not by our internal
 *   vocabulary: "I am organising" / "I am a guest" / "I am on the
 *   door". The operator surface is ours alone and never a door.
 * - Every route belongs to exactly one door. A new page that is
 *   not on this map fails the platform-map test — no orphan pages,
 *   no page living in two places.
 * - Each destination says in one plain line what it is for, in
 *   both languages, so a stranger knows before tapping.
 * - Breadcrumbs come from this map, so "where am I" is always
 *   answerable the same way everywhere (Fluent/Primer: breadcrumb
 *   is secondary navigation, always beside the main navigation,
 *   current page marked, never a link to itself).
 */

export type DoorId = "organiser" | "guest" | "door";

export interface MapDestination {
  /** Route pattern as it lives under src/app, e.g. "/events/[id]/guests". */
  route: string;
  /** Where a tap goes; null when the page needs a link/code first. */
  href: string | null;
  en: string;
  ar: string;
  whatEn: string;
  whatAr: string;
  /** Show on the public map (help page). Private/deep pages stay off. */
  listed: boolean;
  /** UX-A: the ONE start for this kind of person. Exactly one per
   * door (pinned in tests/ux-entry-ia.test.ts) — a stranger is
   * never offered three competing "start here" destinations. */
  primary?: boolean;
}

export interface MapDoor {
  id: DoorId;
  en: string;
  ar: string;
  whatEn: string;
  whatAr: string;
  destinations: MapDestination[];
}

export const PLATFORM_MAP: MapDoor[] = [
  {
    id: "organiser",
    en: "I am organising an occasion",
    ar: "أنا بنظّم مناسبة",
    whatEn: "Create the occasion, invite people, and watch replies come in.",
    whatAr: "اعمل المناسبة، ادعُ الناس، وشوف الردود وهي بتوصل.",
    destinations: [
      { route: "/", href: "/", en: "Start here", ar: "ابدأ من هنا", whatEn: "See what the platform does and pick your occasion.", whatAr: "شوف المنصة بتعمل إيه واختار مناسبتك.", listed: false },
      { route: "/templates", href: "/templates", en: "Ready-made invitations", ar: "دعوات جاهزة", whatEn: "Starting designs inside Create: pick one, then make it yours.", whatAr: "تصاميم للبداية جوه الإنشاء: اختار واحد وخليه بتاعك.", listed: false },
      { route: "/studio", href: "/studio", en: "Create", ar: "إنشاء", whatEn: "The one place to start: occasion, names, design, then share your link.", whatAr: "المكان الواحد للبداية: المناسبة، الأسماء، التصميم، وبعدين شارك اللينك.", listed: true, primary: true },
      { route: "/templates/sample/[key]", href: null, en: "See an invitation as guests see it", ar: "شوف الدعوة زي ما الضيوف هيشوفوها", whatEn: "A live example before you commit to anything.", whatAr: "مثال حي قبل ما تلتزم بأي حاجة.", listed: false },
      { route: "/home", href: "/home", en: "My occasions", ar: "مناسباتي", whatEn: "Sign in and find everything you created in one place.", whatAr: "ادخل بحسابك وهتلاقي كل اللي عملته في مكان واحد.", listed: true },
      { route: "/solutions", href: "/solutions", en: "What fits my occasion?", ar: "إيه اللي يناسب مناسبتي؟", whatEn: "Weddings, companies, conferences and venues, explained plainly.", whatAr: "أفراح وشركات ومؤتمرات وقاعات، بشرح بسيط.", listed: true },
      { route: "/solutions/[slug]", href: null, en: "One kind of occasion, explained", ar: "نوع مناسبة واحد، مشروح", whatEn: "What you get and how it works for this kind.", whatAr: "هتاخد إيه وبيشتغل إزاي للنوع ده.", listed: false },
      { route: "/solutions/egypt", href: "/solutions/egypt", en: "Occasions in Egypt", ar: "مناسبات في مصر", whatEn: "Engagements, katb kitab and henna, the way they happen here.", whatAr: "خطوبة وكتب كتاب وحنة، زي ما بتحصل عندنا.", listed: false },
      { route: "/solutions/egypt/[occasion]", href: null, en: "One Egyptian occasion, explained", ar: "مناسبة مصرية واحدة، مشروحة", whatEn: "What you get and how it works for this occasion.", whatAr: "هتاخد إيه وبيشتغل إزاي للمناسبة دي.", listed: false },
      { route: "/home/profile", href: "/home/profile", en: "My account", ar: "حسابي", whatEn: "Your name, your data, and leaving if you ever want to.", whatAr: "اسمك وبياناتك، والمغادرة لو حبيت في أي وقت.", listed: false },
      { route: "/events/new", href: "/events/new", en: "Professional setup", ar: "الإعداد الاحترافي", whatEn: "Hall, seating, meals and door team — opened from inside Create when you need them.", whatAr: "القاعة والمقاعد والأكل وفريق الباب — بتتفتح من جوه الإنشاء لما تحتاجها.", listed: false },
      { route: "/events", href: "/home", en: "My occasions", ar: "مناسباتي", whatEn: "Takes you to your occasions.", whatAr: "بيوديك لمناسباتك.", listed: false },
      { route: "/events/[id]", href: null, en: "One occasion, at a glance", ar: "مناسبة واحدة، في لمحة", whatEn: "Who replied, who is coming, and what needs you.", whatAr: "مين رد، ومين جاي، وإيه اللي محتاجك.", listed: false },
      { route: "/events/[id]/guest-view", href: null, en: "See it as your guests", ar: "شاهدوها كما يراها ضيوفكم", whatEn: "Your real invitation as a working sample — nothing is recorded.", whatAr: "دعوتكم الحقيقية كنموذج يعمل — لا يُسجَّل شيء.", listed: false },
      { route: "/events/[id]/guests", href: null, en: "Guests and replies", ar: "الضيوف والردود", whatEn: "The guest list, invitations, and every reply.", whatAr: "قائمة الضيوف والدعوات وكل الردود.", listed: false },
      { route: "/events/[id]/settings", href: null, en: "Occasion settings", ar: "إعدادات المناسبة", whatEn: "Names, photos, hall, and how entry works.", whatAr: "الأسماء والصور والقاعة وطريقة الدخول.", listed: false },
      { route: "/events/[id]/report", href: null, en: "After the night: the report", ar: "بعد الليلة: التقرير", whatEn: "Who came, who did not, and the numbers that matter.", whatAr: "مين جه ومين مجاش، والأرقام اللي تهمك.", listed: false },
      { route: "/events/[id]/duplicate", href: null, en: "Repeat this occasion", ar: "كرر المناسبة دي", whatEn: "Start again from the same setup, without guest data.", whatAr: "ابدأ من نفس الإعداد، من غير بيانات ضيوف.", listed: false },
      { route: "/events/[id]/open", href: null, en: "Open my occasion", ar: "افتح مناسبتي", whatEn: "Your saved occasion, ready to open when you are.", whatAr: "مناسبتك المحفوظة، جاهزة تتفتح وقت ما تحب.", listed: false },
      { route: "/halls", href: "/home", en: "My halls", ar: "قاعاتي", whatEn: "Your halls live with your occasions.", whatAr: "قاعاتك موجودة مع مناسباتك.", listed: false },
      { route: "/halls/new", href: "/halls/new", en: "Add your hall", ar: "ضيف قاعتك", whatEn: "Draw or upload your hall once, reuse it every time.", whatAr: "ارسم قاعتك أو ارفعها مرة، واستخدمها كل مرة.", listed: false },
      { route: "/team", href: "/team", en: "People who help me", ar: "الناس اللي بتساعدني", whatEn: "Helpers with their own accounts and clear permissions.", whatAr: "مساعدين بحساباتهم وصلاحيات واضحة.", listed: false },
      { route: "/prepared", href: "/prepared", en: "Prepared for you", ar: "جاهز لك", whatEn: "What waits for your decision, what is being watched, and what is done. Nothing is sent for you.", whatAr: "اللي مستني قرارك، واللي بيتراقب، واللي خلص. مفيش حاجة بتتبعت بدالك.", listed: false },
      { route: "/settings/integrations", href: "/settings/integrations", en: "Integrations for developers", ar: "الربط مع برامجك للمطورين", whatEn: "Notes to your own program, only after you approve each exact one.", whatAr: "ملاحظات لبرنامجك، بس بعد ما توافق على كل واحدة بالظبط.", listed: false },
      { route: "/agent", href: "/prepared", en: "Your assistant", ar: "مساعدك", whatEn: "It proposes designs, halls and seating. You approve.", whatAr: "بيقترح تصميمات وقاعات ومقاعد، وانت اللي بتوافق.", listed: false },
      { route: "/agent/approvals", href: "/prepared", en: "Requests waiting for you", ar: "طلبات مستنية قرارك", whatEn: "Nothing runs until you approve the exact change.", whatAr: "مفيش حاجة بتتنفذ غير لما توافق على التغيير بالظبط.", listed: false },
      { route: "/automation", href: "/prepared", en: "Reminders that prepare themselves", ar: "تذكيرات بتتجهز لوحدها", whatEn: "Watch for a moment and get a reminder or draft prepared. Nothing is sent for you.", whatAr: "راقب لحظة وخلي تذكير أو مسودة يتجهزوا ليك. مفيش حاجة بتتبعت بدالك.", listed: false },
      { route: "/help", href: "/help", en: "Help, without the runaround", ar: "مساعدة، من غير لف ودوران", whatEn: "Plain answers and this map.", whatAr: "إجابات بسيطة والخريطة دي.", listed: false },
      { route: "/pricing", href: "/pricing", en: "Pricing", ar: "الأسعار", whatEn: "Free to build and preview; test ranges, exact amount confirmed before any payment.", whatAr: "البناء والمعاينة مجانًا؛ نطاقات اختبار، والمبلغ الدقيق بيتأكد قبل أي دفع.", listed: false },
      { route: "/privacy", href: "/privacy", en: "Your data stays yours", ar: "بياناتك بتفضل بتاعتك", whatEn: "What we keep, why, and how to take it or erase it.", whatAr: "بنحتفظ بإيه وليه، وإزاي تاخده أو تمسحه.", listed: false },
      { route: "/docs", href: "/docs", en: "For developers", ar: "للمطورين", whatEn: "The public interface, documented.", whatAr: "الواجهة العامة، موثقة.", listed: false },
    ],
  },
  {
    id: "guest",
    en: "I am a guest",
    ar: "أنا ضيف",
    whatEn: "You received an invitation link. Open it, reply, and keep your entry card.",
    whatAr: "وصلك رابط دعوة. افتحه، رد، وخلي بطاقة دخولك معاك.",
    destinations: [
      { route: "/invite/[token]", href: null, en: "Your invitation", ar: "دعوتك", whatEn: "Opens from the link you were sent; no account needed.", whatAr: "بتتفتح من الرابط اللي وصلك، من غير حساب.", listed: false },
      { route: "/invite/general/[eventId]", href: null, en: "The invitation everyone shares", ar: "الدعوة اللي الكل بيشاركها", whatEn: "One link for all guests; write your name and reply.", whatAr: "رابط واحد لكل الضيوف، اكتب اسمك ورد.", listed: false },
      { route: "/invite", href: "/invite/recover", en: "Lost your invitation link?", ar: "رابط دعوتك ضاع؟", whatEn: "Get back to your invitation.", whatAr: "ارجع لدعوتك.", listed: false },
      { route: "/invite/recover", href: "/invite/recover", en: "Lost your invitation link?", ar: "رابط دعوتك ضاع؟", whatEn: "Recover your invitation without an account.", whatAr: "استرجع دعوتك من غير حساب.", listed: true, primary: true },
    ],
  },
  {
    id: "door",
    en: "I am on the door",
    ar: "أنا على الباب",
    whatEn: "Welcome guests in: scan their card or find their name. Works offline.",
    whatAr: "استقبل الضيوف: امسح بطاقتهم أو دور على اسمهم. بيشتغل من غير نت.",
    destinations: [
      { route: "/door", href: "/door", en: "The door screen", ar: "شاشة الباب", whatEn: "Start here on the night; if the organiser gave you a door link, open that instead.", whatAr: "ابدأ من هنا في الليلة، ولو المنظم اداك رابط باب افتحه هو.", listed: true, primary: true },
      { route: "/checkin", href: null, en: "The door screen", ar: "شاشة الباب", whatEn: "Older address; takes you to the same door screen.", whatAr: "عنوان قديم، بيوديك لنفس شاشة الباب.", listed: false },
    ],
  },
];

/** Ours alone — never a public door, never listed on the map. */
export const OPERATOR_ROUTES = ["/operator"] as const;

const ALL_DESTINATIONS: { door: MapDoor; destination: MapDestination }[] =
  PLATFORM_MAP.flatMap((door) =>
    door.destinations.map((destination) => ({ door, destination })),
  );

/** Match a concrete pathname against a route pattern with [params]. */
function routeMatches(pattern: string, pathname: string): boolean {
  const patternParts = pattern.split("/").filter(Boolean);
  const pathParts = pathname.split("/").filter(Boolean);
  if (patternParts.length !== pathParts.length) return false;
  return patternParts.every(
    (part, i) => part.startsWith("[") || part === pathParts[i],
  );
}

export function destinationForPath(
  pathname: string,
): { door: MapDoor; destination: MapDestination } | null {
  // Exact static routes win over parameterised ones (/events/new
  // is creation, not an event whose id is "new").
  const exact = ALL_DESTINATIONS.find((d) => d.destination.route === pathname);
  if (exact) return exact;
  return (
    ALL_DESTINATIONS.find((d) => routeMatches(d.destination.route, pathname)) ??
    null
  );
}

export function doorForPath(pathname: string): DoorId | "operator" | null {
  if ((OPERATOR_ROUTES as readonly string[]).includes(pathname)) return "operator";
  return destinationForPath(pathname)?.door.id ?? null;
}

export interface Crumb {
  labelEn: string;
  labelAr: string;
  href: string | null;
  current: boolean;
}

/**
 * Breadcrumb for a page, from the map: door first, then the page.
 * The current page is marked and never links to itself (Fluent 2 /
 * Primer). Unknown paths get no breadcrumb rather than a wrong one.
 */
export function breadcrumbForPath(pathname: string): Crumb[] {
  const found = destinationForPath(pathname);
  if (!found) return [];
  const { door, destination } = found;
  const home = primaryStartFor(door.id) ?? door.destinations.find((d) => d.href && d.listed);
  const crumbs: Crumb[] = [
    {
      labelEn: door.en,
      labelAr: door.ar,
      href: home?.href ?? null,
      current: false,
    },
  ];
  if (destination.route !== home?.route) {
    crumbs.push({
      labelEn: destination.en,
      labelAr: destination.ar,
      href: null,
      current: true,
    });
  } else {
    crumbs[0].current = true;
    crumbs[0].href = null;
  }
  return crumbs;
}

/** UX-A: the one start for a kind of person, from the map itself. */
export function primaryStartFor(doorId: DoorId): MapDestination | null {
  const door = PLATFORM_MAP.find((d) => d.id === doorId);
  return door?.destinations.find((d) => d.primary && d.listed && d.href) ?? null;
}
