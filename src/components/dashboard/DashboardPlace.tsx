"use client";

/**
 * Dashboard place panel (shape S8) — one of the five real places
 * (Home/Guests/Invitation/Night) is visible at a time; the
 * facts live in dashboardPlaces.ts. Hidden places stay mounted
 * (state, polling counts, print targets survive; Share prints),
 * but the host sees one calm place, not an anchor scroll.
 * Waheed per place: purpose line, the distinct element leads
 * (first section), ONE gold next step in the place header.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { formatNeedsCount } from "@/lib/i18n-client";
import { resolveSettingsAnchor } from "@/components/settings/settingsGroups";
import { scrollToAnchorWhenReady } from "@/components/settings/anchorScroll";
import {
  DASHBOARD_PLACES,
  placeForHash,
  placeVisible,
  type DashboardPlaceId,
  type PlaceCaps,
} from "./dashboardPlaces";

/**
 * Active place from the hash: canonical #place-<id>, legacy
 * section/group anchors land in their place and scroll to the
 * section once visible. A place that stops existing for this
 * event's capabilities falls back to Overview — never a ghost.
 */
export function useDashboardPlace(caps: PlaceCaps) {
  const [active, setActive] = useState<DashboardPlaceId>("home");
  const capsRef = useRef(caps);
  capsRef.current = caps;

  const showForHash = useCallback((hash: string) => {
    const found = placeForHash(hash);
    if (!found) return;
    // Night exists only with the door on. A legacy night/hall/
    // print anchor on a doorless occasion lands where that work
    // now lives (hall/print/settings behind the quiet line in
    // Home) — never a ghost room, never lost.
    const placeId = placeVisible(found, capsRef.current) ? found : "home";
    setActive(placeId);
    const raw = hash.replace(/^#/, "");
    if (!raw.startsWith("place-")) {
      // Legacy anchors resolve to real ids; the room form loads
      // lazily, so scroll retries bounded until the field renders.
      // night-pin absent (no door) falls to the door field, then
      // the room itself — the host always lands somewhere real.
      const target = resolveSettingsAnchor(hash);
      scrollToAnchorWhenReady(target, {
        fallbacks: [
          ...(target === "night-pin" ? ["settings-door"] : []),
          `place-${placeId}`,
        ],
        expectedHash: hash.startsWith("#") ? hash : `#${hash}`,
      });
    }
  }, []);

  useEffect(() => {
    if (window.location.hash) showForHash(window.location.hash);
    const onHashChange = () => showForHash(window.location.hash);
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a[href^="#"]');
      const href = anchor?.getAttribute("href");
      if (href && href.length > 1) showForHash(href);
    };
    window.addEventListener("hashchange", onHashChange);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("click", onClick);
    };
  }, [showForHash]);

  // Capabilities arrive with the payload: a deep link to Hall/
  // Door was rejected at mount (caps unknown), so re-apply the
  // hash once caps land; if the active place is off for this
  // event, Overview is the honest landing.
  useEffect(() => {
    if (window.location.hash) showForHash(window.location.hash);
    if (!placeVisible(active, caps)) setActive("home");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caps]);

  return { active, setActive };
}

/**
 * Mount-on-first-visit, then keep: a room's heavy manager (guest
 * paste draft, selection) survives room switches, while the
 * occasion home never pays for it before the host goes there.
 */
export function useMountedWhenActive(active: boolean): boolean {
  const [visited, setVisited] = useState(false);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  return visited;
}

export interface PlaceNextStep {
  href: string;
  label: string;
}

export default function DashboardPlace({
  placeId,
  active,
  needCount,
  nextStep,
  children,
}: {
  placeId: DashboardPlaceId;
  active: boolean;
  needCount: number;
  /** The one gold next step of this place, or null when none is honest. */
  nextStep: PlaceNextStep | null;
  children: ReactNode;
}) {
  const { dict, lang } = useLang();
  const def = DASHBOARD_PLACES.find((p) => p.id === placeId)!;
  const headingId = `${def.anchor}-heading`;
  return (
    <section
      id={def.anchor}
      data-place={placeId}
      data-place-distinct={def.distinctEn}
      aria-labelledby={headingId}
      hidden={!active}
      className={`mt-6 scroll-mt-6 ${!active && placeId === "night" ? "print:block" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id={headingId} className="chrome-title text-xl">
          {dict[def.labelKey]}
        </h2>
        {needCount > 0 && (
          <span className="inline-flex items-center" data-place-needs-dot>
            <span aria-hidden className="bg-gold-solid h-2.5 w-2.5 rounded-full" />
            <span className="sr-only">
              {formatNeedsCount(needCount, dict.dashGroupNeedsOne, dict.dashGroupNeeds)}
            </span>
          </span>
        )}
        <span className="flex-1" />
        {nextStep && (
          <Link
            href={nextStep.href}
            data-place-next={placeId}
            className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
          >
            {nextStep.label}
          </Link>
        )}
      </div>
      <p className="mt-1 text-[20px] font-semibold leading-snug">
        {lang === "ar" ? def.purposeAr : def.purposeEn}
      </p>
      <div className="host-group-body">{children}</div>
    </section>
  );
}
