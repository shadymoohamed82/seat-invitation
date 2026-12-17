"use client";

/**
 * Home business nav (clarity slice C, audit F10/P1-7): the pill
 * row that jumps to calendar/clients/events/halls/team/repeat now
 * lights where the organizer currently is (scroll-spy, same band
 * as the dashboard HostMenu) and stays one scrollable row instead
 * of wrapping into rows that push the business down the page.
 * Client leaf only — HomeBusiness stays a server component and
 * passes the already-localized labels down.
 */
import { useScrollSpy } from "@/components/shared/useScrollSpy";

export default function HomeBusinessNav({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string }[];
}) {
  const ids = items.map((item) => item.href.replace("#", ""));
  const [activeId, setActive] = useScrollSpy(ids);
  return (
    <nav
      data-home-division-map
      aria-label={label}
      className="anchor-nav-row mt-6 flex gap-2 overflow-x-auto pb-1"
    >
      {items.map((item) => {
        const id = item.href.replace("#", "");
        const active = activeId === id;
        return (
          <a
            key={item.href}
            href={item.href}
            aria-current={active ? "true" : undefined}
            onClick={() => setActive(id)}
            className={`anchor-nav-link min-h-11 shrink-0 rounded-full border px-4 py-2 text-sm font-bold${
              active ? " is-active" : ""
            }`}
          >
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}
