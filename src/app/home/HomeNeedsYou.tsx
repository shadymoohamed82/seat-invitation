import type { Dict } from "@/lib/i18n";
import type { ReactNode } from "react";

/**
 * Design42 S5 — "Needs you" on the account home: one queue,
 * 3 rows shown, each naming its occasion and linking to the
 * act; the rest expand in place under one "and N more" row
 * (WorldClass39: linking to #events never revealed them).
 * Hairline rows, no card; empty is one calm line. Aggregated
 * across upcoming events by the page — never a dead count.
 */
export default function HomeNeedsYou({
  items,
  dict,
}: {
  items: { label: ReactNode; href: string }[];
  dict: Dict;
}) {
  const shown = items.slice(0, 3);
  const more = items.length - shown.length;
  return (
    <section
      id="home-needs"
      data-home-needs={items.length > 0 ? "open" : "clear"}
      className="home-anchor mt-6 scroll-mt-8"
      aria-label={dict.needsYouTitle}
    >
      <h2 className="text-base font-bold">{dict.needsYouTitle}</h2>
      {items.length === 0 ? (
        <p className="chrome-ink-2 mt-1 text-sm">{dict.needsNone}</p>
      ) : (
        <ul className="mt-1 divide-y" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
          {shown.map((item, i) => (
            // Static per render; two items for one event can share
            // an href, so the index is the stable key.
            <li key={i}>
              <a
                href={item.href}
                className="flex min-h-11 items-center gap-2 py-2 text-sm font-semibold"
              >
                <span className="min-w-0 flex-1">{item.label}</span>
                <span aria-hidden className="chrome-ink-2 rtl:-scale-x-100">›</span>
              </a>
            </li>
          ))}
          {more > 0 && (
            <li>
              <details>
                <summary className="chrome-ink-2 flex min-h-11 cursor-pointer list-none items-center py-2 text-sm font-semibold underline underline-offset-4 [&::-webkit-details-marker]:hidden">
                  {dict.homeNeedsMore.replace("{count}", String(more))}
                  <span aria-hidden className="ms-1">⌄</span>
                </summary>
                <ul className="divide-y" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
                  {items.slice(3).map((item, i) => (
                    <li key={i}>
                      <a href={item.href}
                        className="flex min-h-11 items-center gap-2 py-2 text-sm font-semibold">
                        <span className="min-w-0 flex-1">{item.label}</span>
                        <span aria-hidden className="chrome-ink-2 rtl:-scale-x-100">›</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
