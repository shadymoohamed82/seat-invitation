"use client";

/**
 * The ONE host header. `display` = landing masthead. Shape S1:
 * the wayfinding row is the nav spine (NavSpine) — Today · My
 * occasions/My events · Create · Places & people (business
 * only) · More — so every organizer page answers "where am I,
 * where can I go" the same way, in persona words. Templates is
 * a starting design inside Create, never a top-level place.
 * Guest/door never mount this.
 */
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import NavSpine from "@/components/NavSpine";
import type { SpineVariant } from "@/components/nav-spine-model";

export default function HostHeader({
  eyebrow,
  title,
  subline,
  display = false,
  wayfinding = false,
  spineVariant = "personal",
  parent,
  slim = false,
}: {
  eyebrow: string;
  title: string;
  subline?: string;
  display?: boolean;
  /** Persona spine: business adds Places & people + "My events";
   *  personal (couple/family) never shows the ghost tab. */
  spineVariant?: SpineVariant;
  /** Display masthead + nav spine (templates doors): a persona
   *  world stays pure below, but the visitor is never stranded
   *  without labelled exits. The spine owns the toggles. */
  wayfinding?: boolean;
  /** Event parent for deep event pages (guests/settings/duplicate):
   *  crumbs read Today › event › page, the event name host-typed. */
  parent?: { href: string; label: string };
  /** 48px-bar form: emotion line + one fact line, no eyebrow/banner. */
  slim?: boolean;
}) {
  if (display) {
    return (
      <header className="relative text-center">
        {wayfinding ? (
          <div className="text-start">
            <NavSpine variant={spineVariant} title={title} parent={parent} />
          </div>
        ) : (
          <div className="absolute end-0 top-0 flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        )}
        <p className="eyebrow eyebrow-gold pt-12 sm:pt-16">{eyebrow}</p>
        <h1 className="display-promise mx-auto mt-5 max-w-3xl">{title}</h1>
        {subline && <p className="lede mx-auto mt-6 max-w-xl">{subline}</p>}
      </header>
    );
  }
  if (slim) {
    return (
      <header>
        <NavSpine variant={spineVariant} title={title} parent={parent} />
        <h1 className="chrome-title chrome-ink mt-4 text-2xl leading-tight sm:text-3xl">{title}</h1>
        {subline && <p className="chrome-ink-2 mt-1 text-[13px] leading-relaxed">{subline}</p>}
      </header>
    );
  }
  return (
    <header>
      <NavSpine variant={spineVariant} title={title} parent={parent} />
      <div className="mt-8">
        <p className="eyebrow eyebrow-gold">{eyebrow}</p>
        <h1 className="chrome-title chrome-ink mt-2 text-4xl leading-[1.05] sm:text-5xl">{title}</h1>
        {subline && (
          <p className="chrome-ink-2 mt-2 max-w-md text-sm leading-relaxed">{subline}</p>
        )}
      </div>
    </header>
  );
}
