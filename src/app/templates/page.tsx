import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang, type Dict } from "@/lib/i18n";
import { listBuiltinTemplates } from "@/features/templates";
import {
  PERSONAS,
  PERSONA_ACCENT,
  filterStartersForPersona,
  isPersonaId,
  starterChips,
  type PersonaId,
} from "@/lib/shared/persona-front-door";
import HostHeader from "@/components/HostHeader";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.galleryTitle} — ${dict.brand}` };
}

const STARTER_NAME_KEYS: Record<string, keyof Dict> = {
  "annual-dinner": "starterAnnualDinnerName",
  wedding: "starterWeddingName",
  "standing-reception": "starterStandingReceptionName",
  conference: "starterConferenceName",
};

/**
 * Template gallery per persona (Wave 3 Slice 4, audit T4/T5):
 * the four read-only starters, visible BEFORE sign-in — a visitor
 * from a persona door sees their kind of night first, with chips
 * derived from each starter's real defaults (starterChips), then
 * starts through the existing creation flow with the template
 * pre-loaded (?template=). Nothing here creates anything and
 * nothing is forced: every starter stays changeable in the form.
 * Hall owners get the my-halls entry instead of a starter card —
 * their library is their own halls (Slice 3), not a preset.
 */
export default async function TemplatesGalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ persona?: string }>;
}) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const { persona: rawPersona } = await searchParams;
  const persona: PersonaId | null = isPersonaId(rawPersona) ? rawPersona : null;
  const active = PERSONAS.find((p) => p.id === persona) ?? null;

  // Declutter (Shady 2026-12-13): a persona door shows ONLY its
  // own world — its one starter (or, for halls, the my-halls
  // entry) and one gold next step. The other personas' templates
  // used to render below as soup ("دخلت توهت"). They stay one
  // deliberate tap away: the quiet switch at the bottom, or the
  // all-templates gallery (no persona), which shows everything.
  const starters = listBuiltinTemplates();
  const ordered = filterStartersForPersona(persona, starters);

  return (
    <main className="rise mx-auto max-w-3xl px-5 pb-20 pt-6">
      <HostHeader
        display
        eyebrow={dict.brand}
        title={active ? dict[active.titleKey] : dict.galleryTitle}
        subline={active ? dict[active.whatKey] : dict.galleryWhat}
      />

      {active && (
        <div
          aria-hidden
          className="mx-auto mt-8 h-px w-24"
          style={{ background: PERSONA_ACCENT[active.id] }}
        />
      )}

      {persona === null && (
      <nav aria-label={dict.galleryTitle} className="mt-10 flex flex-wrap justify-center gap-2">
        <Link
          href="/templates"
          aria-current={persona === null ? "page" : undefined}
          className={`rounded-full border px-4 py-2 text-sm font-bold ${
            persona === null ? "btn-gold" : "chrome-ink-2"
          }`}
          style={{ borderColor: "var(--chrome-line-strong)" }}
        >
          {dict.galleryAllPersonas}
        </Link>
        {PERSONAS.map((p) => (
          <Link
            key={p.id}
            href={`/templates?persona=${p.id}`}
            aria-current={persona === p.id ? "page" : undefined}
            className={`rounded-full border px-4 py-2 text-sm font-bold ${
              persona === p.id ? "btn-gold" : "chrome-ink-2"
            }`}
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {dict[p.titleKey]}
          </Link>
        ))}
      </nav>
      )}

      {(persona === null || persona === "halls") && (
        <section
          className="persona-door mt-10"
          aria-label={dict.personaHallsTitle}
        >
          <h2 className="door-name">
            {dict.personaHallsTitle}
          </h2>
          <p className="door-what">
            {dict.galleryHallsWhat}
          </p>
          <Link
            href="/home#my-halls"
            className="btn-gold mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
          >
            {dict.galleryHallsAction}
          </Link>
        </section>
      )}

      <div className="mt-4">
        {ordered.map((starter) => {
          const key = starter.id.replace("builtin-", "");
          const nameKey = STARTER_NAME_KEYS[key];
          const isPersonaStarter = active?.starterKey === key;
          return (
            <article key={starter.id} className="persona-door" data-persona-starter={isPersonaStarter || undefined}>
              <h2 className="door-name">
                {nameKey ? dict[nameKey] : starter.name}
              </h2>
              <ul className="chrome-ink-2 mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label={dict.galleryTitle}>
                {starterChips(starter.snapshot, dict).map((chip) => (
                  <li key={chip}>
                    {chip}
                  </li>
                ))}
              </ul>
              <Link
                href={`/events/new?template=${encodeURIComponent(starter.id)}`}
                className="btn-gold mt-4 inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
              >
                {dict.galleryStartWith}
              </Link>
            </article>
          );
        })}
      </div>

      {active && (
        <nav
          aria-label={dict.doorSwitchTitle}
          className="hairline-rule mt-14 pt-6 text-sm"
        >
          <p className="chrome-ink-2">{dict.doorSwitchTitle}</p>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {PERSONAS.filter((p) => p.id !== active.id).map((p) => (
              <Link key={p.id} href={p.href} className="quiet-link font-semibold">
                {dict[p.titleKey]}
              </Link>
            ))}
            <Link href="/templates" className="quiet-link font-semibold">
              {dict.doorSeeAllTemplates}
            </Link>
          </p>
        </nav>
      )}
    </main>
  );
}
