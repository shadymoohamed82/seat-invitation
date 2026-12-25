"use client";

/**
 * Wedding ceremony quiet chapters — the good-to-know details
 * (doors/dress/parking/children, only what the couple typed)
 * and our story, extracted verbatim from WeddingCeremony
 * (Design44 file-size assembly; same pattern as
 * WeddingSealedEnvelope). Pure presentation: the parent owns
 * section order, the preview tap wiring and the opening
 * ritual; absent data stays a clean absence, never a shell.
 */
import type { HTMLAttributes } from "react";
import { SansDigits } from "@/components/ui";
import type { Dict } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import styles from "./wedding-ceremony.module.css";

export interface CeremonyNightDetails {
  doorsTime?: string;
  dress?: string;
  parking?: string;
  children?: string;
}

export function CeremonyDetails({
  rich,
  theme,
  gold,
  dict,
  lang,
}: {
  rich?: CeremonyNightDetails;
  theme: VenueTheme;
  gold: string;
  dict: Dict;
  lang?: string;
}) {
  // Letter-spacing disconnects Arabic's joined letters: the
  // caps/tracking label voice is English-only (finish3).
  const dtClass = `text-xs font-bold ${lang === "ar" ? "" : "uppercase tracking-wide"}`;
  if (!(rich?.doorsTime || rich?.dress || rich?.parking || rich?.children)) {
    return null;
  }
  return (
    <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12`} style={{ order: 90, backgroundColor: theme.surface }} aria-label={dict.ceremonyDetails}>
      <h2 className="eyebrow" style={{ color: gold }}>{dict.ceremonyDetails}</h2>
      <dl className="mx-auto mt-6 max-w-sm space-y-3 text-start">
        {rich?.doorsTime && (<div className="flex items-baseline justify-between gap-4"><dt className={dtClass} style={{ color: gold }}>{dict.filmDoorsTime}</dt><dd dir="auto" className="font-serif text-base"><SansDigits text={rich.doorsTime} /></dd></div>)}
        {rich?.dress && (<div className="flex items-baseline justify-between gap-4"><dt className={dtClass} style={{ color: gold }}>{dict.filmDress}</dt><dd dir="auto" className="break-words font-serif text-base">{rich.dress}</dd></div>)}
        {rich?.parking && (<div className="flex items-baseline justify-between gap-4"><dt className={dtClass} style={{ color: gold }}>{dict.filmParking}</dt><dd dir="auto" className="break-words font-serif text-base">{rich.parking}</dd></div>)}
        {rich?.children && (<div className="flex items-baseline justify-between gap-4"><dt className={dtClass} style={{ color: gold }}>{dict.filmChildren}</dt><dd dir="auto" className="break-words font-serif text-base">{rich.children}</dd></div>)}
      </dl>
    </section>
  );
}

export function CeremonyStory({
  story,
  order,
  theme,
  gold,
  dict,
  preview,
  tapProps,
}: {
  story: string;
  order: number;
  theme: VenueTheme;
  gold: string;
  dict: Dict;
  /** Host editor/Studio preview: section taps to its editor. */
  preview: boolean;
  tapProps: HTMLAttributes<HTMLElement>;
}) {
  return (
    <section data-reveal data-part="section" className={`${styles.sectionFrame} ${styles.paper} mt-12 ${preview ? "cursor-pointer" : ""}`} style={{ order, backgroundColor: theme.surface }} aria-label={preview ? dict.designEditStory : dict.filmOurStory} {...tapProps}>
      <h2 className="eyebrow" style={{ color: gold }}>{dict.filmOurStory}</h2>
      <p dir="auto" className="mx-auto mt-5 max-w-sm font-serif text-lg leading-relaxed">
        {story}
      </p>
    </section>
  );
}
