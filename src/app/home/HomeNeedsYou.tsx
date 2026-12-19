import type { Dict } from "@/lib/i18n";
import type { ReactNode } from "react";

/**
 * Division 2 of /home — "what needs me now" (comprehension B):
 * aggregated across upcoming events, each item a 44px link to
 * its event section, never a dead count. It renders first under
 * the action row; when nothing needs the host it says so in one
 * quiet line instead of vanishing (a vanished strip reads as a
 * broken strip) or shouting like an alert.
 */
export default function HomeNeedsYou({
  items,
  dict,
}: {
  items: { label: ReactNode; href: string }[];
  dict: Dict;
}) {
  return (
    <section
      id="home-needs"
      data-home-needs={items.length > 0 ? "open" : "clear"}
      className={`${items.length > 0 ? "chrome-card p-4" : ""} home-anchor mt-6 scroll-mt-8`}
      aria-label={dict.needsYouTitle}
    >
      <h2 className="font-serif text-xl font-semibold">{dict.needsYouTitle}</h2>
      {items.length === 0 ? (
        <p className="chrome-ink-2 mt-1 text-sm">{dict.needsNone}</p>
      ) : (
        <ul className="mt-2 divide-y" style={{ borderColor: "var(--chrome-line)" }}>
          {items.map((item, i) => (
            // Static per render; two items for one event can share
            // an href, so the index is the stable key.
            <li key={i}>
              <a
                href={item.href}
                className="flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
