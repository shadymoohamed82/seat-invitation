import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { worldJourney } from "@/lib/shared/world-journey";
import { worldVars } from "@/lib/shared/occasion-worlds";
import type { CSSProperties } from "react";
import { WEDDING_DESIGNS } from "@/lib/shared/wedding-design";
import {
  sampleHrefFor,
  startHrefFor,
  type TemplateCatalogueEntry,
} from "./template-catalogue";
import TemplateWorldPreview from "./TemplateWorldPreview";

/**
 * TemplateLiveCard — one catalogue entry on the gallery shelf
 * (Coherence36 Lane A). The depiction is TemplateWorldPreview,
 * the same form the landing hero and solutions render, fed by
 * the same catalogue entry — never a hand-assembled miniature
 * with its own maps. Two actions only (choice diet): open the
 * real invitation as a guest (the preview itself), then start
 * with this world. Internal capability badges never reach this
 * guest-facing card; the starter's real defaults stay host-side
 * truth in the creation form.
 *
 * Efficiency37 defect 2: the wedding card hid the choice it
 * sells — three approved worlds invisible until inside studio,
 * four identical "Start with this template" labels. The wedding
 * card now shows its three worlds (seasonal Winter Arch is not
 * a fourth world and stays out), each a miniature of its sealed
 * scene — material ground, arch, seal, sample names — with its
 * own see-it and start links carrying the design. Every card's
 * start link names its world visibly, in the page language.
 */
const COPY = {
  en: {
    worlds: "Three wedding worlds — pick the night that feels like yours",
    see: "See it as a guest",
    startWith: (name: string) => `Start with ${name}`,
  },
  ar: {
    worlds: "تلات عوالم للفرح — اختاروا الليلة اللي شبهكم",
    see: "شوفوها كضيوف",
    startWith: (name: string) => `ابدأوا بـ${name}`,
  },
} as const;

export default function TemplateLiveCard({
  entry,
  dict,
  lang,
  priority = false,
}: {
  entry: TemplateCatalogueEntry;
  dict: Dict;
  lang: Lang;
  /** First card only: its photo is the gallery LCP candidate. */
  priority?: boolean;
}) {
  const starterName = entry.starterNameKey
    ? dict[entry.starterNameKey]
    : dict[entry.sampleNameKey];
  const journey = worldJourney(entry.key, lang);
  const copy = COPY[lang];
  const weddingWorlds =
    entry.key === "wedding"
      ? WEDDING_DESIGNS.filter((d) => d.id !== "winter-arch")
      : [];
  return (
    <article
      className="template-live p41-world"
      data-template-live={entry.key}
      data-world={entry.world.layout}
      style={worldVars(entry.world) as CSSProperties}
    >
      {/* Heading + the world's one line lead; the invitation is
          the proof under them, never text after the card. */}
      <div className="template-live-body">
        <h2 className="p41-world-name">{starterName}</h2>
        {entry.worldLine && (
          <p className="sys-small mt-1" style={{ color: "var(--w-muted)" }}>
            {entry.worldLine[lang]}
          </p>
        )}
      </div>
      {/* Action one of two: the invitation itself opens the real
          sample as a guest, language in the URL. */}
      <Link
        href={sampleHrefFor(entry.key, lang)}
        data-world-action="guest"
        className="block"
      >
        {/* WCAG 2.5.3: intent as sr-only prefix instead of an
            aria-label that excluded the card's visible text. */}
        <span className="sr-only">
          {`${journey.previewLabel}: ${starterName} — `}
        </span>
        <TemplateWorldPreview
          entry={entry}
          dict={dict}
          lang={lang}
          priority={priority}
          openLabel={journey.previewLabel}
        />
      </Link>
      {weddingWorlds.length > 0 && (
        <section
          aria-label={copy.worlds}
          data-wedding-worlds
          className="template-live-body"
        >
          <h3 className="sys-small font-extrabold">{copy.worlds}</h3>
          <ul className="mt-3 grid gap-3">
            {weddingWorlds.map((design) => (
              <li
                key={design.id}
                data-wedding-world={design.world}
                className="p41-wedding-world overflow-hidden"
                style={{
                  background: design.theme.bg,
                  color: design.theme.ink,
                  borderColor: design.theme.gold,
                }}
              >
                {/* Miniature sealed scene: material ground, arch,
                    seal, the sample names — seen, not described. */}
                <span aria-hidden="true" className="block px-5 pb-2 pt-5 text-center">
                  <span
                    className="sys-arch mx-auto block max-w-[11rem] border px-4 pb-4 pt-6"
                    style={{
                      background: design.theme.surface,
                      borderColor: design.theme.gold,
                    }}
                  >
                    <span className="block font-serif text-lg font-semibold leading-snug">
                      {dict[entry.sampleNameKey]}
                    </span>
                    <span
                      className="mx-auto mt-3 flex h-9 w-9 items-center justify-center rounded-full border text-[0.65rem] font-bold"
                    >
                      {lang === "ar" ? "ل · ع" : "L · O"}
                    </span>
                  </span>
                </span>
                <span className="block px-5 pb-5 text-center">
                  <span className="block text-base font-extrabold tracking-tight">
                    {dict[design.nameKey]}
                  </span>
                  <span
                    className="mx-auto mt-1 block max-w-sm text-sm leading-relaxed"
                    style={{ color: design.theme.muted }}
                  >
                    {dict[design.descKey]}
                  </span>
                  <span className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                    <Link
                      href={`${sampleHrefFor(entry.key, lang)}?design=${design.id}`}
                      data-world-action="guest-world"
                      className="sys-link"
                      style={{ color: design.theme.ink }}
                    >
                      {copy.see}
                      <span className="sr-only">: {dict[design.nameKey]}</span>
                    </Link>
                    <Link
                      href={startHrefFor(entry, lang, design.id)}
                      data-world-action="start-world"
                      className="template-start btn-secondary"
                      style={{
                        background: design.theme.ink,
                        color: design.theme.bg,
                        borderColor: design.theme.ink,
                      }}
                    >
                      {copy.startWith(dict[design.nameKey])}
                    </Link>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* Action two: start with this world — the one next step
          under the preview, named for its world. For wedding the
          three world starts above are that step; a fourth generic
          start would re-hide the choice. */}
      {weddingWorlds.length === 0 && (
        <div className="template-live-body flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link
            href={startHrefFor(entry, lang)}
            data-world-action="start"
            className="template-start btn-secondary"
          >
            {copy.startWith(starterName)}
          </Link>
        </div>
      )}
    </article>
  );
}
