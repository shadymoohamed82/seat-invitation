/**
 * Shape S1 — the signed-in nav spine model (pure, no React).
 *
 * One spine everywhere the host header mounts, persona words:
 * Today · My occasions/My events · Create · Places & people
 * (business only — a couple never sees a ghost tab) · More.
 * Simplify2: Create is ONE direct door to /studio — no menu of
 * three competing starts (studio / new occasion / designs).
 * Starting designs and the professional hall setup live inside
 * Create as quiet disclosures (strength behind curtain); the
 * Assistant is the teddy already there, not a separate door.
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
  | "places" | "more" | "halls" | "team" | "myTemplates" | "assistant"
  | "prepared" | "integrations" | "help" | "profile" | "privacy"
  | "primaryNav" | "breadcrumbNav";

export const SPINE_COPY: Record<Lang, Record<SpineLabelKey, string>> = {
  en: {
    today: "Today",
    occasionsPersonal: "My occasions",
    occasionsBusiness: "My events",
    create: "Create",
    places: "Places & people",
    more: "More",
    halls: "My halls",
    team: "Your team",
    myTemplates: "My templates",
    assistant: "Assistant",
    prepared: "Prepared for you",
    integrations: "Integrations",
    help: "Help",
    profile: "Your profile",
    privacy: "Privacy",
    primaryNav: "Main",
    breadcrumbNav: "Breadcrumb",
  },
  ar: {
    today: "اليوم",
    occasionsPersonal: "مناسباتي",
    occasionsBusiness: "فعالياتي",
    create: "إنشاء",
    places: "الأماكن والناس",
    more: "المزيد",
    halls: "قاعاتي",
    team: "فريقك",
    myTemplates: "قوالبي",
    assistant: "المساعد",
    prepared: "جاهز لك",
    integrations: "الربط مع برامجك",
    help: "المساعدة",
    profile: "ملفك الشخصي",
    privacy: "الخصوصية",
    primaryNav: "التنقل الرئيسي",
    breadcrumbNav: "مسار التنقل",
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
    { id: "create", href: "/studio", labelKey: "create" },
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
