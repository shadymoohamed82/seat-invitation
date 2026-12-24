import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  getDict,
  LANG_COOKIE,
  parseLang,
  venueName,
} from "@/lib/i18n";
import {
  cachedDeletedEventByToken,
  cachedDeletedGuestByToken,
  cachedEvent,
  cachedGuestByToken,
  cachedVenue,
} from "../invite-data";
import { UnknownInviteExit } from "@/app/_frame/CalmExit";
import type { Event, Guest } from "@/lib/types";
import InviteFlow from "@/components/InviteFlow";
import { siteBase } from "@/lib/shared/site-url";
import { publicShareMetadata } from "@/lib/shared/seo";
import { sharePreview } from "@/lib/shared/couple-hub";
import {
  ogCardForOccasion,
  shareCardLang,
  shareDateLabel,
} from "@/lib/shared/og-card";

export const dynamic = "force-dynamic";

// Per-guest preview WITHOUT the guest's name (agentic6-B privacy):
// generateMetadata reads the token's guest + event for the event
// name and the date + venue description, but the guest's own name
// never enters title/OG/Twitter meta — a forwarded link or a chat
// crawler must not learn who the invitation was addressed to. The
// name greets them on the invitation itself, behind the tap.
// No new dependency, no
// restructure — the same cachedGuestByToken/cachedEvent/cachedVenue the invite
// API already uses, and the page is already force-dynamic. The preview
// NEVER shows a seat, table, meal, or entry code (those live behind
// the tap), and the image is the monogram seal asset only.
//
// v2.12 (Wave 3, Worker C): the image is now a PNG
// (/og-seal.png, 1200x630, rendered once from /favicon.svg by
// scripts/render-og-seal.ts with the harness's headless Chromium).
// The SVG it replaced does not render in some chat previews
// (WhatsApp included), so the preview showed no image at all.
// The favicon itself stays SVG — only the og image is PNG.
//
// Design44 lane B: the card is occasion-true (its own OG image)
// and its language derives deterministically from the event
// name's own script (shareCardLang) — a crawler sends no language
// cookie, so an Arabic organizer's card now reads Arabic and an
// English one English, identical for every requester and equal
// to the studio preview. An unknown/revoked token falls back to
// the plain invitation title in the platform's default language
// — never a greeting for the wrong name.

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const fallbackDict = getDict("ar");
  const fallback = {
    title: `${fallbackDict.yourInvitation} — ${fallbackDict.brand}`,
  };
  let guest: Guest | undefined;
  let event: Event | undefined;
  try {
    guest = await cachedGuestByToken(token);
    event = guest ? await cachedEvent(guest.eventId) : undefined;
  } catch {
    return fallback;
  }
  if (!guest || !event) return fallback;
  const venue = await cachedVenue(event.venueId);
  const lang = shareCardLang(event.name);
  const dict = getDict(lang);
  // One source (Design43): the same sharePreview builder the
  // general link and the studio card render — the private card
  // the organizer previews is the card this link carries, and
  // the guest's name never enters it.
  const { title, description } = sharePreview({
    eventName: event.name,
    dateLabel: shareDateLabel(event.date, lang),
    venueName: venue ? venueName(venue, lang) : null,
  });
  const base = siteBase();
  return {
    metadataBase: new URL(base),
    title: `${title} — ${dict.brand}`,
    description,
    ...publicShareMetadata(
      lang, dict.brand, title, description,
      ogCardForOccasion(event.eventType).image,
    ),
  };
}

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // Check10-A: a token that resolves to nothing gets the one
  // calm labelled exit (find your invitation) server-side,
  // instead of a client error card after a skeleton. Deleted
  // events and removed guests fall through untouched — their
  // distinct screens keep their own words. A failed read falls
  // through to the flow's retry, never "unknown" by accident.
  try {
    const guest = await cachedGuestByToken(token);
    if (!guest) {
      const [deletedEvent, removedGuest] = await Promise.all([
        cachedDeletedEventByToken(token),
        cachedDeletedGuestByToken(token),
      ]);
      if (!deletedEvent && !removedGuest) {
        const cookieStore = await cookies();
        const dict = getDict(
          parseLang(cookieStore.get(LANG_COOKIE)?.value),
        );
        return <UnknownInviteExit dict={dict} />;
      }
    } else if (!(await cachedEvent(guest.eventId))) {
      const cookieStore = await cookies();
      const dict = getDict(parseLang(cookieStore.get(LANG_COOKIE)?.value));
      return <UnknownInviteExit dict={dict} />;
    }
  } catch {
    // fall through to the client flow
  }
  return <InviteFlow token={token} />;
}
