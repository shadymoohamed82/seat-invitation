"use client";

/**
 * The signed-in nav spine. Today · My occasions/My events ·
 * Create · Places & people (business only) · More. Simplify2:
 * Create is one direct door (no three-start menu); designs and
 * professional setup are quiet disclosures inside Create.
 *
 * Waheed, visible: one distinct element — Create carries the
 * single vivid pill (the next step) and yields it only when
 * Create itself is where you are; choice diet — five places,
 * menus of three-to-five named rooms; where-am-I — the active
 * destination is lit with aria-current, never colour alone.
 * Persona words follow the variant; a couple's spine has no
 * Places & people ghost tab. Guest/door never mount this.
 *
 * Identity34 navigation grammar (researched, study-not-copy):
 * landmarks are named for their job — Main vs Breadcrumb, never
 * a destination word (NN/g: breadcrumbs supplement, hierarchy
 * not history; on phones the trail shortens to the parent).
 * Menus are keyboard-complete (WAI-ARIA menu pattern adapted
 * to links): ArrowDown opens to the first item, arrows/Home/
 * End move, Escape closes and returns focus to the trigger,
 * Tab closes and moves on. The current menu item carries
 * aria-current, so "where am I" survives inside a menu too.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarHeart, ChevronDown, Ellipsis, MapPin, Plus, Sun,
  type LucideIcon,
} from "lucide-react";
import { LanguageToggle, useLang } from "@/components/LanguageProvider";
import { localizedHref } from "@/lib/shared/public-lang";
import { ThemeToggle } from "@/components/ui";
import ArchMark from "@/components/design/ArchMark";
import FrameNavItem from "@/components/design/FrameNavItem";
import {
  activeSpineId, SPINE_COPY, spineDestinations,
  type SpineDestination, type SpineId, type SpineVariant,
} from "@/components/nav-spine-model";

const ICONS: Record<SpineId, LucideIcon> = {
  today: Sun,
  occasions: CalendarHeart,
  create: Plus,
  places: MapPin,
  more: Ellipsis,
};

function useHash(): string {
  const [hash, setHash] = useState("");
  useEffect(() => {
    const read = () => setHash(window.location.hash);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return hash;
}

function SpineMenu({
  destination, label, itemLabel, active, vividNext, open, onToggle, onClose,
  currentHref,
}: {
  destination: SpineDestination;
  label: string;
  itemLabel: (key: SpineDestination["labelKey"]) => string;
  active: boolean;
  /** Single vivid next step; yields inside one event, where that
      event's work — never "create another" — is the next step. */
  vividNext: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  /** pathname+hash, so the item you are on says so in the menu. */
  currentHref: string;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const menuId = `spine-menu-${destination.id}`;

  const focusItem = (index: number) => {
    const items = menuRef.current?.querySelectorAll<HTMLElement>("[role='menuitem']");
    if (!items?.length) return;
    items[Math.max(0, Math.min(index, items.length - 1))]?.focus();
  };
  const closeAndRefocus = () => {
    onClose();
    triggerRef.current?.focus();
  };
  const onTriggerKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) onToggle();
      // The menu mounts this render; focus after it exists.
      requestAnimationFrame(() =>
        focusItem(e.key === "ArrowDown" ? 0 : Number.MAX_SAFE_INTEGER));
    } else if (e.key === "Escape" && open) {
      closeAndRefocus();
    }
  };
  const onMenuKey = (e: KeyboardEvent) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); closeAndRefocus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); focusItem(at + 1 >= items.length ? 0 : at + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); focusItem(at - 1 < 0 ? items.length - 1 : at - 1); }
    else if (e.key === "Home") { e.preventDefault(); focusItem(0); }
    else if (e.key === "End") { e.preventDefault(); focusItem(items.length - 1); }
    else if (e.key === "Tab") onClose();
  };

  return (
    <div className="spine-menu-wrap">
      <FrameNavItem
        variant="wayfinding"
        label={<>{label}<ChevronDown aria-hidden="true" size={14} className="spine-chevron" data-open={open || undefined} /></>}
        Icon={ICONS[destination.id]}
        active={active}
        next={vividNext}
        onClick={onToggle}
        onKeyDown={onTriggerKey}
        buttonRef={triggerRef}
        ariaHaspopup="menu"
        ariaExpanded={open}
        ariaControls={menuId}
      />
      {open && (
        <ul ref={menuRef} id={menuId} className="spine-menu" role="menu" aria-label={label} onKeyDown={onMenuKey}>
          {destination.menu?.map((item) => (
            <li key={item.id} role="none">
              <Link
                role="menuitem"
                href={item.href}
                className="spine-menu-item"
                aria-current={item.href === currentHref ? "page" : undefined}
                onClick={onClose}
              >
                {itemLabel(item.labelKey)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function NavSpine({
  variant = "personal",
  title,
  parent,
}: {
  variant?: SpineVariant;
  /** Current page name for the breadcrumb on deep pages. */
  title?: string;
  parent?: { href: string; label: string };
}) {
  const { lang, dict } = useLang();
  const pathname = usePathname() ?? "/";
  const hash = useHash();
  const [openId, setOpenId] = useState<SpineId | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const copy = SPINE_COPY[lang];
  const active = activeSpineId(pathname, hash);
  const insideEvent = pathname.startsWith("/events/") && pathname !== "/events/new";
  const destinations = spineDestinations(variant);
  const deep = pathname.split("/").filter(Boolean).length > 1;

  useEffect(() => { setOpenId(null); }, [pathname]);
  useEffect(() => {
    if (!openId) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpenId(null);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [openId]);

  return (
    <div className="wayfinding" ref={rootRef}>
      <nav aria-label={copy.primaryNav} className="wayfinding-bar">
        <Link href={localizedHref("/", lang)} className="wayfinding-brand" aria-label={dict.brand}>
          <ArchMark />
          <span>{dict.brand}</span>
        </Link>
        <ul className="wayfinding-links">
          {destinations.map((d) => (
            <li key={d.id}>
              {d.menu ? (
                <SpineMenu
                  destination={d}
                  label={copy[d.labelKey]}
                  itemLabel={(key) => copy[key]}
                  active={active === d.id}
                  vividNext={d.id === "create" && active !== "create" && !insideEvent}
                  open={openId === d.id}
                  onToggle={() => setOpenId(openId === d.id ? null : d.id)}
                  onClose={() => setOpenId(null)}
                  currentHref={`${pathname}${hash}`}
                />
              ) : (
                <FrameNavItem
                  variant="wayfinding"
                  href={d.href}
                  label={copy[d.labelKey]}
                  Icon={ICONS[d.id]}
                  active={active === d.id}
                  next={d.id === "create" && active !== "create" && !insideEvent}
                />
              )}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </nav>
      {deep && title && (
        <nav aria-label={copy.breadcrumbNav} className="wayfinding-crumbs" data-has-parent={parent ? "true" : undefined}>
          <ol>
            <li className="wayfinding-crumb-root"><Link href="/home">{parent ? copy.occasionsBusiness : copy.today}</Link></li>
            {parent && (
              <>
                <li aria-hidden="true" className="wayfinding-sep wayfinding-sep-root">›</li>
                <li className="wayfinding-crumb-parent"><Link href={parent.href}><bdi>{parent.label}</bdi></Link></li>
              </>
            )}
            <li aria-hidden="true" className="wayfinding-sep">›</li>
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
      )}
    </div>
  );
}
