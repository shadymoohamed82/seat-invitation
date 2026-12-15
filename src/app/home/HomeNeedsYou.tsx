import type { Dict } from "@/lib/i18n";
import type { ReactNode } from "react";

/**
 * The "Needs you" strip on the Organizer Home (Phase 4, O2) — the
 * dashboard's NeedsYou pattern, aggregated across upcoming events:
 * each item is a link to its section, never a dead count. When
 * nothing needs the host, the strip says so instead of vanishing
 * (a vanished strip reads as a broken strip).
 */
export default function HomeNeedsYou({
  items,
  dict,
}: {
  items: { label: ReactNode; href: string }[];
  dict: Dict;
}) {
  return (
    <section id="home-needs"
      className="mt-4 scroll-mt-8 rounded-2xl border p-4"
      style={{ borderColor: "#C9A22766" }}
      aria-label={dict.needsYouTitle}
    >
      <h2 className="font-serif text-xl font-semibold">{dict.needsYouTitle}</h2>
      {items.length === 0 ? (
        <p className="mt-1 text-sm opacity-70">{dict.needsNone}</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {items.map((item, i) => (
            // The list is static per render; two items for one event
            // can share an href, so the index is the stable key.
            <li key={i}>
              <a href={item.href} className="font-semibold underline">
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
