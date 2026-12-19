import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  formatEventDate,
  getDict,
  LANG_COOKIE,
  parseLang,
  venueName,
} from "@/lib/i18n";
import { parseGeneralSegment } from "@/lib/shared/named-link";
import { getDeletedEvent, getEvent } from "@/features/events";
import { UnknownInviteExit } from "@/app/_frame/CalmExit";
import { getVenue } from "@/features/seating";
import GeneralLinkForm from "@/components/GeneralLinkForm";
import { siteBase } from "@/lib/shared/site-url";
import { sharePreview } from "@/lib/shared/couple-hub";

export const dynamic = "force-dynamic";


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
  // Shape S7 one source: the same sharePreview builder the
  // couple hub's share card renders — edit name/date/place
  // anywhere and both previews move together.
  const { title, description } = sharePreview({
    eventName: event.name,
    dateLabel: formatEventDate(new Date(event.date), lang),
    venueName: venue ? venueName(venue, lang) : null,
  });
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
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // Named couple link: the slug is decoration; only the
  // unguessable event id resolves. A slug-only guess gets the
  // same answer as an unknown id — nothing to enumerate.
  // Check10-A: that answer is now the one calm labelled exit
  // (find your invitation), not a bare 404 or a client error
  // card. A DELETED event falls through: the form's own deleted
  // screen keeps its distinct words. A failed read also falls
  // through to the form's retry — never "unknown" by accident.
  const eventId = parseGeneralSegment(segment);
  if (!eventId) return <UnknownInviteExit dict={dict} />;
  try {
    const event = await getEvent(eventId);
    if (!event && !(await getDeletedEvent(eventId)))
      return <UnknownInviteExit dict={dict} />;
  } catch {
    // fall through to the client form
  }
  return <GeneralLinkForm eventId={eventId} />;
}
