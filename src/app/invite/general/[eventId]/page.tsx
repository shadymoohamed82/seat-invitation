import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  formatEventDate,
  getDict,
  LANG_COOKIE,
  parseLang,
  venueName,
} from "@/lib/i18n";
import { parseGeneralSegment } from "@/lib/shared/named-link";
import { getEvent } from "@/features/events";
import { getVenue } from "@/features/seating";
import GeneralLinkForm from "@/components/GeneralLinkForm";

export const dynamic = "force-dynamic";

function siteBase(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "https://seat-invitation.vercel.app";
}

// The general link is the wedding default — ONE link the couple
// sends every guest, usually through WhatsApp — so its chat
// preview is the invitation's first impression. It now carries
// the same preview shape as the private invite (event name,
// date + venue, seal image; never a seat, meal, code or price),
// minus the guest greeting: this link names no guest. An
// unknown id falls back to the plain invitation title, exactly
// like the page's own 404 — nothing to enumerate.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ eventId: string }>;
}): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const fallback = { title: `${dict.yourInvitation} — ${dict.brand}` };
  const { eventId: segment } = await params;
  const eventId = parseGeneralSegment(segment);
  if (!eventId) return fallback;
  let event;
  try {
    event = await getEvent(eventId);
  } catch {
    return fallback;
  }
  if (!event) return fallback;
  const venue = await getVenue(event.venueId).catch(() => undefined);
  const title = event.name;
  const description = venue
    ? `${formatEventDate(new Date(event.date), lang)} · ${venueName(venue, lang)}`
    : formatEventDate(new Date(event.date), lang);
  return {
    metadataBase: new URL(siteBase()),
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

export default async function GeneralInvitePage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId: segment } = await params;
  // Named couple link: the slug is decoration; only the
  // unguessable event id resolves. A slug-only guess gets the
  // same 404 as an unknown id — nothing to enumerate.
  const eventId = parseGeneralSegment(segment);
  if (!eventId) notFound();
  return <GeneralLinkForm eventId={eventId} />;
}
