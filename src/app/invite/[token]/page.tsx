import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  formatEventDate,
  getDict,
  LANG_COOKIE,
  parseLang,
  venueName,
} from "@/lib/i18n";
import { getDeletedEventByToken, getEvent } from "@/features/events";
import { getDeletedGuestByToken, getGuestByToken } from "@/features/guests";
import { UnknownInviteExit } from "@/app/_frame/CalmExit";
import { getVenue } from "@/features/seating";
import type { Event, Guest } from "@/lib/types";
import InviteFlow from "@/components/InviteFlow";
import { siteBase } from "@/lib/shared/site-url";

export const dynamic = "force-dynamic";

// Per-guest preview WITHOUT the guest's name (agentic6-B privacy):
// generateMetadata reads the token's guest + event for the event
// name and the date + venue description, but the guest's own name
// never enters title/OG/Twitter meta — a forwarded link or a chat
// crawler must not learn who the invitation was addressed to. The
// name greets them on the invitation itself, behind the tap.
// No new dependency, no
// restructure — the same getGuestByToken/getEvent/getVenue the invite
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
// Honest limits, recorded: (1) the preview language follows the
// request's language cookie — a chat crawler sends none, so it reads
// English; the guest's own language lives in the host's message text
// instead. (2) An unknown/revoked token falls back to the plain
// invitation title — never a greeting for the wrong name.

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const fallback = { title: `${dict.yourInvitation} — ${dict.brand}` };
  let guest: Guest | undefined;
  let event: Event | undefined;
  try {
    guest = await getGuestByToken(token);
    event = guest ? await getEvent(guest.eventId) : undefined;
  } catch {
    return fallback;
  }
  if (!guest || !event) return fallback;
  const venue = await getVenue(event.venueId);
  const title = event.name;
  const description = venue
    ? `${formatEventDate(new Date(event.date), lang)} · ${venueName(venue, lang)}`
    : formatEventDate(new Date(event.date), lang);
  const base = siteBase();
  return {
    metadataBase: new URL(base),
    title: `${title} — ${dict.brand}`,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: "/og-seal.png", alt: dict.brand, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og-seal.png"],
    },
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
    const guest = await getGuestByToken(token);
    if (!guest) {
      const [deletedEvent, removedGuest] = await Promise.all([
        getDeletedEventByToken(token),
        getDeletedGuestByToken(token),
      ]);
      if (!deletedEvent && !removedGuest) {
        const cookieStore = await cookies();
        const dict = getDict(
          parseLang(cookieStore.get(LANG_COOKIE)?.value),
        );
        return <UnknownInviteExit dict={dict} />;
      }
    } else if (!(await getEvent(guest.eventId))) {
      const cookieStore = await cookies();
      const dict = getDict(parseLang(cookieStore.get(LANG_COOKIE)?.value));
      return <UnknownInviteExit dict={dict} />;
    }
  } catch {
    // fall through to the client flow
  }
  return <InviteFlow token={token} />;
}
