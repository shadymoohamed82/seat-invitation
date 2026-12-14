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
export const PERSONA_PHOTO: Record<AtmospherePersona, string> = {
  hero: "/imagery/halls.jpg",
  weddings: "/imagery/weddings.jpg",
  halls: "/imagery/halls.jpg",
  conferences: "/imagery/conferences.jpg",
  companies: "/imagery/companies.jpg",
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
      <Image
        src={PERSONA_PHOTO[persona]}
        alt=""
        fill
        sizes={sizes}
        priority={priority}
        className="ds-photo-img"
      />
      <span className="ds-photo-shade" />
    </span>
  );
}
