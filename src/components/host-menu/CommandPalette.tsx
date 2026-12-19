"use client";

/**
 * CommandPalette — Cmd/Ctrl+K for the HOST interior only.
 * Mounted by HostMenu (dashboard); guest + door pages never mount
 * HostMenu, so they never see SaaS chrome. Destinations are the
 * host-menu model itself — one nav truth, no new routes, and no
 * guest data ever enters the palette (labels + hrefs only).
 * Keyboard: type to filter (EN/AR labels), arrows move, Enter
 * goes, Esc closes and focus returns to the opener.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import { visibleDestinations } from "./hostMenuModel";
import type { PlaceCaps } from "@/components/dashboard/dashboardPlaces";

export interface PaletteItem { id: string; label: string; href: string }

/**
 * Pure filter, exported for tests: substring, case-insensitive,
 * and Arabic-aware — diacritics (harakat) and tatweel are
 * decoration a returning organizer may type or omit (S10).
 */
export function normalizePaletteText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u0652\u0670\u0640]/g, "")
    .toLowerCase()
    .trim();
}

export function filterPalette(items: PaletteItem[], query: string): PaletteItem[] {
  const q = normalizePaletteText(query);
  if (!q) return items;
  return items.filter((i) => normalizePaletteText(i.label).includes(q));
}

export default function CommandPalette({
  settingsHref,
  duplicateHref,
  variant,
  caps,
}: {
  settingsHref: string;
  duplicateHref: string;
  variant: "rail";
  /** Off places never appear in the palette (S8 ghost absence). */
  caps: PlaceCaps;
}) {
  const { dict } = useLang();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  const items = useMemo<PaletteItem[]>(
    () =>
      visibleDestinations("rail", caps).map((d) => ({
        id: d.id,
        label: dict[d.labelKey],
        href: d.href ?? (d.id === "settings" ? settingsHref : duplicateHref),
      })),
    [dict, settingsHref, duplicateHref, caps],
  );
  const shown = filterPalette(items, query);

  useEffect(() => {
    if (variant !== "rail") return; // one global listener, not two
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setQuery(""); setAt(0);
      dlg.showModal();
      inputRef.current?.focus();
    }
    if (!open && dlg.open) dlg.close();
  }, [open ]);

  const go = (item: PaletteItem | undefined) => {
    if (!item) return;
    setOpen(false);
    if (item.href.startsWith("#")) {
      window.location.hash = item.href;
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
        className="cmdk-opener"
      >
        <Search aria-hidden size={18} />
        <span className="flex-1 text-start">{dict.commandPaletteOpen}</span>
        <kbd dir="ltr" className="cmdk-kbd">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialogRef}
        aria-label={dict.commandPaletteTitle}
        className="cmdk print:hidden"
        onClose={() => { setOpen(false); openerRef.current?.focus(); }}
        onClick={(e) => { if (e.target === dialogRef.current) setOpen(false); }}
      >
        <div className="cmdk-box">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setAt(0); }}
            placeholder={dict.commandPalettePlaceholder}
            aria-label={dict.commandPalettePlaceholder}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={shown[at] ? `cmdk-${shown[at].id}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setAt((v) => Math.min(v + 1, shown.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setAt((v) => Math.max(v - 1, 0)); }
              if (e.key === "Enter") { e.preventDefault(); go(shown[at]); }
            }}
          />
          <ul id="cmdk-list" role="listbox" aria-label={dict.commandPaletteTitle}>
            {shown.map((item, i) => (
              <li key={item.id} id={`cmdk-${item.id}`} role="option" aria-selected={i === at}>
                <button
                  type="button"
                  className={i === at ? "cmdk-row cmdk-row-on" : "cmdk-row"}
                  onMouseEnter={() => setAt(i)}
                  onClick={() => go(item)}
                >
                  {item.label}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="cmdk-empty">{dict.commandPaletteEmpty}</li>}
          </ul>
        </div>
      </dialog>
    </>
  );
}
