"use client";

/**
 * The ONE host header (Step 7, integration round, F P10).
 *
 * Every host page used to re-implement the same header — eyebrow +
 * serif H1 + ThemeToggle + LanguageToggle — so a feel change landed
 * six times or not at all. This component is that header, once:
 * the eyebrow (usually the brand, sometimes the event name), the
 * title, and an optional subline. It renders exactly what the
 * pages rendered before (same classes, same toggles); the only
 * normalisation is the H1's leading-tight, which most pages
 * already had.
 *
 * Used on the Step 7 surfaces only (/, /home, /home/profile,
 * /events/new, guests list). The dashboard keeps its own
 * DashboardHeader (event links + live state) and the door /
 * check-in pages keep theirs — this step does not re-header the
 * codebase, it only stops the sixth copy of this one header.
 *
 * "use client": the toggles are client components, and the guests
 * list (a client component) imports this header — a server
 * component could not be imported from there.
 */
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";

export default function HostHeader({
  eyebrow,
  title,
  subline,
}: {
  eyebrow: string;
  title: string;
  subline?: string;
}) {
  return (
    <header className="flex items-start justify-between gap-4">
      <div>
        <p className="eyebrow" style={{ color: "#C9A227" }}>
          {eyebrow}
        </p>
        <h1 className="font-serif mt-2 text-4xl font-semibold leading-tight">
          {title}
        </h1>
        {subline && (
          <p className="mt-2 max-w-md text-sm leading-relaxed opacity-70">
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
