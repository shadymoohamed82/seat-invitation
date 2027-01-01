"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Atmosphere, { type AtmospherePersona } from "./Atmosphere";

/**
 * PersonaPhoto — own imagery over the Atmosphere SVG underlay.
 * Licence/provenance: docs/imagery-licences.md (own generated,
 * representative room, never a real venue, never in the DB).
 * Fallback contract (slice D): the underlay is that world's OWN
 * composition (Atmosphere), and a photo that fails to load is
 * removed — the art beneath is the graceful state, never a
 * broken-image hole or another persona's room. Decorative:
 * alt="" (the door name beside it carries the meaning).
 */
/** Every world carries its own honest own-generated photo — no
 *  occasion borrows another persona's room (a wedding ballroom
 *  dressed as a baby shower would be a lie). Provenance for all
 *  ten: docs/imagery-licences.md. The Atmosphere SVG underlay
 *  stays the graceful fallback under every photo. */
/* "organizer" is deliberately absent: own Atmosphere art only,
   never another persona's photo (conferences included). */
export const PERSONA_PHOTO: Partial<Record<AtmospherePersona, string>> = {
  hero: "/imagery/halls.jpg",
  weddings: "/imagery/weddings.jpg",
  halls: "/imagery/halls.jpg",
  conferences: "/imagery/conferences.jpg",
  companies: "/imagery/companies.jpg",
  engagement: "/imagery/engagement.jpg",
  "katb-kitab": "/imagery/katb-kitab.jpg",
  henna: "/imagery/henna.jpg",
  birthday: "/imagery/birthday.jpg",
  graduation: "/imagery/graduation.jpg",
  "baby-shower": "/imagery/baby-shower.jpg",
};

export default function PersonaPhoto({
  persona,
  priority = false,
  sizes = "(max-width: 640px) 100vw, 50vw",
}: {
  persona: AtmospherePersona;
  priority?: boolean;
  sizes?: string;
}) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  // A photo that already failed before hydration never fires
  // onError again — check the settled state once on mount.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);
  const src = PERSONA_PHOTO[persona];
  return (
    <span className="ds-photo" aria-hidden="true" data-photo-world={persona} data-photo-fallback={failed || !src ? "art" : undefined}>
      <Atmosphere persona={persona} />
      {src && !failed && (
        <Image
          ref={imgRef}
          src={src}
          alt=""
          fill
          sizes={sizes}
          priority={priority}
          className="ds-photo-img"
          onError={() => setFailed(true)}
        />
      )}
      <span className="ds-photo-shade" />
    </span>
  );
}
