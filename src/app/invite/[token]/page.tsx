import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  formatEventDate,
  getDict,
  LANG_COOKIE,
  parseLang,
  venueName,
} from "@/lib/i18n";
import { getEvent } from "@/lib/events";
import { getGuestByToken } from "@/lib/guests";
import { getVenue } from "@/lib/venues";
import type { Event, Guest } from "@/lib/types";
import InviteFlow from "@/components/InviteFlow";

export const dynamic = "force-dynamic";

// v2.8 (§e.2) — per-guest preview, implemented (not the generic
// fallback): generateMetadata reads the token's guest + event, so the
// preview title greets the guest by first name + event name and the
// description carries the date + venue. No new dependency, no
// restructure — the same getGuestByToken/getEvent/getVenue the invite
// API already uses, and the page is already force-dynamic. The preview
// NEVER shows a seat, table, meal, or entry code (those live behind
// the tap), and the image is the monogram seal asset only.
//
// Honest limits, recorded: (1) the preview language follows the
// request's language cookie — a chat crawler sends none, so it reads
// English; the guest's own language lives in the host's message text
// instead. (2) The seal is an SVG (/favicon.svg); some chat previews
// do not render SVG images — a PNG render of the seal would be the
// follow-up if a preview ever shows no image. (3) An unknown/revoked
// token falls back to the plain invitation title — never a greeting
// for the wrong name.
function siteBase(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "https://seat-invitation.vercel.app";
}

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
  const firstName = guest.name.trim().split(/\s+/)[0] || guest.name;
  const venue = await getVenue(event.venueId);
  const title = `${firstName} — ${event.name}`;
  const description = venue
    ? `${formatEventDate(new Date(event.date), lang)} · ${venueName(venue, lang)}`
    : formatEventDate(new Date(event.date), lang);
  const base = siteBase();
  return {
    metadataBase: new URL(base),
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: "/favicon.svg", alt: dict.brand }],
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: ["/favicon.svg"],
    },
  };
}

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <InviteFlow token={token} />;
}
