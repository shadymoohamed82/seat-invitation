import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { AiAssistantRegistration } from "@/features/ai-assistant";
import NavSpine from "@/components/NavSpine";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import StudioClient from "@/components/studio/StudioClient";
import { BackLink } from "@/components/shared/back-link";
import { isStudioOccasion } from "@/lib/shared/studio-draft";
import { localizedHref } from "@/lib/shared/public-lang";
import { parseWeddingDesignParam } from "@/lib/shared/wedding-design";
import { alternatesFor } from "@/lib/shared/seo";

export const dynamic = "force-dynamic";

/**
 * The Studio (2026-12-17, Global Vision S2) — the named place an
 * invitation is made, no longer buried in Settings. Explore and
 * edit before signup (local draft only, no server row); the
 * session is resolved here so the save step knows whether the
 * claim is "sign in and return" or "create now" — the draft
 * itself never leaves the device until creation.
 */
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // SEO/AEO: canonical + EN/AR hreflang + description, but the
  // Studio is a tool surface — solutions pages are the index
  // landings, so noindex here (no duplicate thin entry).
  return {
    title: `${dict.editorTitle} — ${dict.brand}`,
    description: dict.studioGuideWhat,
    alternates: alternatesFor("/studio", lang),
    robots: { index: false, follow: true },
  };
}

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ occasion?: string; design?: string | string[] }> ;
}) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value,
  );
  // Simplify2: a starting design / entrance may preset the
  // occasion — validated against the launch set, never trusted.
  const { occasion, design } = await searchParams;
  // Efficiency37: a world picked in the catalogue arrives as a
  // validated ?design= preset — studio opens in that world.
  const initialDesignId = parseWeddingDesignParam(design);
  const initialOccasion = isStudioOccasion(occasion) ? occasion : null;
  return (
    <>
      <AiAssistantRegistration pageKind="studio" pageName={dict.editorTitle} />
      {/* Shape S1: the Studio joins the nav spine — it was an
          orphan reachable by one quiet link. Create is lit here;
          the spine owns the theme/language toggles. */}
      <div data-sys="studio"><OrganizerShell>
      <header className="mx-auto max-w-6xl px-4 pt-2">
        <NavSpine title={dict.editorTitle} />
        <BackLink href={localizedHref("/home", lang)} label={dict.menuMyEvents} />
      </header>
      <StudioClient signedIn={session !== null} initialOccasion={initialOccasion} initialDesignId={initialDesignId} />
      </OrganizerShell></div>
    </>
  );
}
