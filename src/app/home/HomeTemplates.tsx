import Link from "next/link";
import { homeTemplateUseHref } from "@/lib/organizer-home";
import { templateHallLine } from "@/lib/template-display";
import type { Dict, Lang } from "@/lib/i18n";
import type { TemplateSummary } from "@/lib/templates";
import { SansDigits } from "@/components/ui";

/**
 * "My templates" on the Organizer Home (Phase 4, O3).
 *
 * The signed-in account's own templates, surfaced — not managed —
 * here: each row names the saved setup (hall line + meals, the
 * same rendering the creation-flow picker and the dashboard list
 * share, via templateHallLine) and links to the EXISTING creation
 * flow with the template pre-loaded (?template=<id>). Rename and
 * delete stay on the source event's dashboard; the home never
 * rebuilds the creation flow and never applies a template itself.
 *
 * Rendered only when the account has at least one template: an
 * empty section would be a dead end — the creation flow's picker
 * already explains templates to a host with none. The demo can
 * never be templated, so no demo row can ever appear here.
 */
export default function HomeTemplates({
  templates,
  dict,
  lang,
}: {
  templates: TemplateSummary[];
  dict: Dict;
  /** Step 5 (D4 follow-up): the current language, for the venue
   * name in the hall line. */
  lang: Lang;
}) {
  if (templates.length === 0) return null;
  return (
    <section className="mt-10" aria-label={dict.homeTemplatesTitle}>
      <h2 className="font-serif text-2xl font-semibold">
        {dict.homeTemplatesTitle}
      </h2>
      <p className="mt-1 text-sm leading-relaxed opacity-70">
        {dict.homeTemplatesWhat}
      </p>
      <ul className="mt-4 space-y-3">
        {templates.map((t) => (
          <li
            key={t.id}
            className="rounded-2xl border p-4"
            style={{ borderColor: "#C9A22744" }}
          >
            <p className="font-bold">
              <SansDigits text={t.name} />
            </p>
            <p className="mt-0.5 text-sm opacity-70">
              {templateHallLine(t, dict.templatesNoHall, dict.templatesTablesSeats, lang)}
            </p>
            {t.meals.length > 0 && (
              <p className="mt-0.5 text-sm opacity-70">{t.meals.join(" · ")}</p>
            )}
            <div className="mt-3">
              <Link
                href={homeTemplateUseHref(t.id)}
                className="btn-gold inline-block rounded-full px-4 py-2 text-sm font-bold tracking-wide"
              >
                {dict.templatesUse}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
