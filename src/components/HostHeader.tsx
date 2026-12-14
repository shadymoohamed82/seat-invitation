"use client";

/**
 * The ONE host header (Step 7, integration round, F P10).
 * Premium round (2026-12-14): `display` variant = landing masthead —
 * centred eyebrow, huge serif promise, centred lede, toggles quiet in
 * the corner. Default variant keeps its structure so host pages stay
 * calm chrome; ceremony belongs to the artefact, not the panel.
 * "use client": the toggles are client components.
 */
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";

export default function HostHeader({
  eyebrow,
  title,
  subline,
  display = false,
}: {
  eyebrow: string;
  title: string;
  subline?: string;
  display?: boolean;
}) {
  if (display) {
    return (
      <header className="relative text-center">
        <div className="absolute end-0 top-0 flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
        <p className="eyebrow eyebrow-gold pt-12 sm:pt-16">{eyebrow}</p>
        <h1 className="display-promise mx-auto mt-5 max-w-3xl">{title}</h1>
        {subline && <p className="lede mx-auto mt-6 max-w-xl">{subline}</p>}
      </header>
    );
  }
  return (
    <header className="flex items-start justify-between gap-4">
      <div>
        <p className="eyebrow eyebrow-gold">{eyebrow}</p>
        <h1 className="chrome-title chrome-ink mt-2 text-4xl leading-tight">
          {title}
        </h1>
        {subline && (
          <p className="chrome-ink-2 mt-2 max-w-md text-sm leading-relaxed">
            {subline}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <LanguageToggle />
      </div>
    </header>
  );
}
