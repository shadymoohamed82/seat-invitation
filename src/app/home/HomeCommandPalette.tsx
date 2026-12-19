"use client";

/**
 * HomeCommandPalette — Cmd/Ctrl+K on /home (clarity slice B).
 *
 * An accelerator beside the wayfinding frame, never its
 * replacement (Linear lesson, audit P2-12): the frame's labelled
 * destinations stay visible; this only speeds the jump to
 * events / templates / halls / new event / help. Reuses the
 * dashboard palette's public filter + cmdk material — one
 * palette language, no second invention. Guest/door never
 * mount it.
 *
 * Signed-out safe by construction: the item builder ignores the
 * events argument entirely when signed out, so no event name or
 * id can ride into an anonymous payload even if a caller passes
 * one by mistake. Signed-in event names are the account's own,
 * server-scoped by the page that already lists them.
 *
 * Waheed: one distinct element stays the gold New event beside
 * it; this opener is quiet chrome. Choice diet: five places,
 * plus the host's own events (capped) when signed in.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import {
  filterPalette,
  type PaletteItem,
} from "@/components/host-menu/CommandPalette";
import type { Dict } from "@/lib/i18n-core";

export interface HomePaletteEvent {
  id: string;
  name: string;
}

const MAX_EVENT_ITEMS = 20;

/** Pure destination builder, exported for tests. */
export function homePaletteItems(
  dict: Dict,
  signedIn: boolean,
  events: readonly HomePaletteEvent[],
  showHalls = true,
): PaletteItem[] {
  const places: PaletteItem[] = signedIn
    ? [{ id: "events", label: dict.menuMyEvents, href: "#events" }]
    : [{ id: "signin", label: dict.homeSignInHeading, href: "#signin" }];
  places.push({ id: "templates", label: dict.templatesTitle, href: "/templates" });
  // Persona-true /home: the couple/family home has no My halls
  // section, so the palette must not offer a jump to an anchor
  // that is not on the page (no dead destinations).
  if (showHalls) {
    places.push({ id: "halls", label: dict.homeHallsTitle, href: "#my-halls" });
  }
  places.push(
    { id: "new", label: dict.newEvent, href: "/events/new" },
    // Shape S10: returners jump straight to making and to the
    // "I want to…" journeys, not only to rooms.
    {
      id: "studio",
      label: dict.studioGuideEyebrow,
      href: "/studio",
    },
    {
      id: "help",
      label: dict.trustFooterHelp,
      href: "/help#journeys",
    },
  );
  if (!signedIn) return places;
  const own = events
    .slice(0, MAX_EVENT_ITEMS)
    .map((e) => ({ id: `event-${e.id}`, label: e.name, href: `/events/${e.id}` }));
  // Own events right after "My events": the jump a returning
  // organizer actually makes, before the generic places.
  return [places[0], ...own, ...places.slice(1)];
}

export default function HomeCommandPalette({
  signedIn,
  events = [],
  showHalls = true,
}: {
  signedIn: boolean;
  events?: readonly HomePaletteEvent[];
  showHalls?: boolean;
}) {
  const { dict, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  const items = useMemo(
    () => homePaletteItems(dict, signedIn, events, showHalls),
    [dict, signedIn, events, showHalls],
  );
  const shown = filterPalette(items, query);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setQuery("");
      setAt(0);
      dlg.showModal();
      inputRef.current?.focus();
    }
    if (!open && dlg.open) dlg.close();
  }, [open]);

  const go = (item: PaletteItem | undefined) => {
    if (!item) return;
    setOpen(false);
    if (item.href.startsWith("#")) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document
        .querySelector(item.href)
        ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
      history.replaceState(null, "", item.href);
    } else {
      window.location.assign(item.href);
    }
  };

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="chrome-btn-secondary inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"
      >
        <Search aria-hidden size={18} />
        <span>{showHalls ? dict.homeCommandOpen : lang === "ar" ? "دوّر في مناسباتك" : "Search your occasions"}</span>
        <kbd dir="ltr" className="cmdk-kbd">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialogRef}
        aria-label={dict.commandPaletteTitle}
        className="cmdk print:hidden"
        onClose={() => {
          setOpen(false);
          openerRef.current?.focus();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) setOpen(false);
        }}
      >
        <div className="cmdk-box">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            placeholder={dict.commandPalettePlaceholder}
            aria-label={dict.commandPalettePlaceholder}
            role="combobox"
            aria-expanded="true"
            aria-controls="home-cmdk-list"
            aria-activedescendant={shown[at] ? `home-cmdk-${shown[at].id}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAt((v) => Math.min(v + 1, shown.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setAt((v) => Math.max(v - 1, 0));
              }
              if (e.key === "Enter") {
                e.preventDefault();
                go(shown[at]);
              }
            }}
          />
          <ul id="home-cmdk-list" role="listbox" aria-label={dict.commandPaletteTitle}>
            {shown.map((item, i) => (
              <li
                key={item.id}
                id={`home-cmdk-${item.id}`}
                role="option"
                aria-selected={i === at}
              >
                <button
                  type="button"
                  className={i === at ? "cmdk-row cmdk-row-on" : "cmdk-row"}
                  onMouseEnter={() => setAt(i)}
                  onClick={() => go(item)}
                >
                  <bdi>{item.label}</bdi>
                </button>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="cmdk-empty">{dict.commandPaletteEmpty}</li>
            )}
          </ul>
        </div>
      </dialog>
    </>
  );
}
