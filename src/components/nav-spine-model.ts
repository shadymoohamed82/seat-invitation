/**
 * Shape S1 — the signed-in nav spine model (pure, no React).
 *
 * One spine everywhere the host header mounts, persona words:
 * Today · My occasions/My events · Create · Places & people
 * (business only — a couple never sees a ghost tab) · More.
 * Templates leaves the top nav and lives inside Create as
 * starting designs; Studio and the Assistant are two taps from
 * anywhere, ending their orphan-link era (studio had exactly one
 * quiet inbound link, automation one). Menus are the choice diet:
 * five spine places, three-to-five named rooms behind each.
 *
 * Labels: existing dictionary words where they exist (the caller
 * passes dict); only the new spine words are local copy below —
 * dictionaries are at their cap, the agent-copy precedent.
 * Language purity is pinned by tests/shape-s1-nav-spine.test.ts.
 */
import type { Lang } from "@/lib/i18n-core";

export type SpineVariant = "personal" | "business";
export type SpineId = "today" | "occasions" | "create" | "places" | "more";

export interface SpineMenuItem {
  id: string;
  href: string;
  labelKey: SpineLabelKey;
}

export interface SpineDestination {
  id: SpineId;
  /** Direct destination; menu destinations have none. */
  href?: string;
  labelKey: SpineLabelKey;
  menu?: SpineMenuItem[];
}

export type SpineLabelKey =
  | "today" | "occasionsPersonal" | "occasionsBusiness" | "create"
  | "places" | "more" | "studio" | "newOccasion" | "newEvent"
  | "designs" | "halls" | "team" | "myTemplates" | "assistant"
  | "prepared" | "integrations" | "help" | "profile" | "privacy";

export const SPINE_COPY: Record<Lang, Record<SpineLabelKey, string>> = {
  en: {
    today: "Today",
    occasionsPersonal: "My occasions",
    occasionsBusiness: "My events",
    create: "Create",
    places: "Places & people",
    more: "More",
    studio: "Invitation studio",
    newOccasion: "New occasion",
    newEvent: "New event",
    designs: "Starting designs",
    halls: "My halls",
    team: "Your team",
    myTemplates: "My templates",
    assistant: "Assistant",
    prepared: "Prepared for you",
    integrations: "Integrations",
    help: "Help",
    profile: "Your profile",
    privacy: "Privacy",
  },
  ar: {
    today: "اليوم",
    occasionsPersonal: "مناسباتي",
    occasionsBusiness: "فعالياتي",
    create: "إنشاء",
    places: "الأماكن والناس",
    more: "المزيد",
    studio: "استوديو الدعوة",
    newOccasion: "مناسبة جديدة",
    newEvent: "فعالية جديدة",
    designs: "تصاميم للبداية",
    halls: "قاعاتي",
    team: "فريقك",
    myTemplates: "قوالبي",
    assistant: "المساعد",
    prepared: "جاهز لك",
    integrations: "الربط مع برامجك",
    help: "المساعدة",
    profile: "ملفك الشخصي",
    privacy: "الخصوصية",
  },
};

export function spineDestinations(variant: SpineVariant): SpineDestination[] {
  const business = variant === "business";
  const destinations: SpineDestination[] = [
    { id: "today", href: "/home", labelKey: "today" },
    {
      id: "occasions",
      href: "/home#events",
      labelKey: business ? "occasionsBusiness" : "occasionsPersonal",
    },
    {
      id: "create",
      labelKey: "create",
      menu: [
        { id: "studio", href: "/studio", labelKey: "studio" },
        {
          id: "new",
          href: "/events/new",
          labelKey: business ? "newEvent" : "newOccasion",
        },
        { id: "designs", href: "/templates", labelKey: "designs" },
      ],
    },
  ];
  if (business) {
    destinations.push({
      id: "places",
      labelKey: "places",
      menu: [
        { id: "halls", href: "/home#my-halls", labelKey: "halls" },
        { id: "team", href: "/team", labelKey: "team" },
        { id: "templates", href: "/home#home-templates", labelKey: "myTemplates" },
      ],
    });
  }
  destinations.push({
    id: "more",
    labelKey: "more",
    menu: [
      { id: "prepared", href: "/prepared", labelKey: "prepared" },
      { id: "integrations", href: "/settings/integrations", labelKey: "integrations" },
      { id: "profile", href: "/home/profile", labelKey: "profile" },
      { id: "help", href: "/help", labelKey: "help" },
      { id: "privacy", href: "/privacy", labelKey: "privacy" },
    ],
  });
  return destinations;
}

/** Tap distance from the spine to every route it owns. */
export function spineReachability(variant: SpineVariant): Map<string, number> {
  const reach = new Map<string, number>();
  for (const d of spineDestinations(variant)) {
    if (d.href) reach.set(d.href, 1);
    for (const item of d.menu ?? []) reach.set(item.href, 2);
  }
  return reach;
}

/**
 * Where am I: the lit spine destination for a route (+ hash on
 * /home, where Today and My occasions share the page). Inside one
 * event the event's own menu owns wayfinding — no spine item lit,
 * exactly as the old frame yielded its gold ring there.
 */
export function activeSpineId(pathname: string, hash: string): SpineId | null {
  if (pathname === "/home") {
    if (hash === "#events") return "occasions";
    if (hash === "#my-halls" || hash === "#home-templates") return "places";
    return "today";
  }
  if (pathname.startsWith("/home/profile")) return "more";
  if (pathname.startsWith("/home/")) return "today";
  if (
    pathname.startsWith("/studio") ||
    pathname.startsWith("/templates") ||
    pathname === "/events/new"
  ) return "create";
  if (pathname.startsWith("/team") || pathname.startsWith("/halls")) return "places";
  if (
    pathname.startsWith("/prepared") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/agent") ||
    pathname.startsWith("/automation") ||
    pathname === "/help" ||
    pathname === "/privacy"
  ) return "more";
  return null;
}
