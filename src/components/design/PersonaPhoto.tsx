import Image from "next/image";
import Atmosphere, { type AtmospherePersona } from "./Atmosphere";

/**
 * PersonaPhoto — own imagery over the Atmosphere SVG underlay.
 * Licence/provenance: docs/imagery-licences.md (own generated,
 * representative room, never a real venue, never in the DB).
 * If the photo fails, the SVG art beneath is the graceful state —
 * never a broken-image hole. Decorative: alt="" (the door name
 * beside it carries the meaning).
 */
/** Only worlds with an honest own-generated photo carry one.
 *  Birthday / graduation / baby-shower have none yet (a wedding
 *  ballroom would be a lie), so they render their own Atmosphere
 *  art alone — see docs/occasion-imagery-music.md. Couple
 *  occasions share the weddings room, which truly fits them. */
export const PERSONA_PHOTO: Partial<Record<AtmospherePersona, string>> = {
  hero: "/imagery/halls.jpg",
  weddings: "/imagery/weddings.jpg",
  halls: "/imagery/halls.jpg",
  conferences: "/imagery/conferences.jpg",
  companies: "/imagery/companies.jpg",
  engagement: "/imagery/weddings.jpg",
  "katb-kitab": "/imagery/weddings.jpg",
  henna: "/imagery/weddings.jpg",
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
  return (
    <span className="ds-photo" aria-hidden="true">
      <Atmosphere persona={persona} />
      {PERSONA_PHOTO[persona] && (
        <Image
          src={PERSONA_PHOTO[persona]}
          alt=""
          fill
          sizes={sizes}
          priority={priority}
          className="ds-photo-img"
        />
      )}
      <span className="ds-photo-shade" />
    </span>
  );
}
