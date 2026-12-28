"use client";

/**
 * The one hall picker card (R2-2, DESIGN §5.2): identical on every
 * surface — mini twin in the hall's OWN colours, one name, city,
 * capacity, one-line identity. New event (StepShape/StepLook), my
 * halls and template surfaces read the hall through hallIdentity(),
 * so the same hall can never wear another hall's colours or name
 * on one screen and its own on the next.
 *
 * Tables absent (my-halls summaries carry no layout) = an identity
 * swatch band in the hall's colours, never a fake twin geometry.
 */
import type { ReactNode } from "react";
import { SeatMap, deepGold } from "@/components/SeatMap";
import { SansDigits } from "@/components/ui";
import {
  hallIdentity,
  type HallIdentityInput,
  type HallLang,
  type HallMode,
} from "@/lib/shared/hall-identity";
import { expandTablePreviews } from "@/lib/shared/table-preview";
import type { HallFeature, TableWithSeats } from "@/lib/types";

export default function HallIdentityCard({
  venue,
  lang,
  mode = "light",
  capacityLabel,
  tables,
  features,
  selected = false,
  onSelect,
  footer,
  photoUrl,
}: {
  venue: HallIdentityInput;
  lang: HallLang;
  mode?: HallMode;
  /** Capacity template with {count} — "seats 300 guests". */
  capacityLabel: string;
  tables?: TableWithSeats[];
  features?: HallFeature[] | null;
  selected?: boolean;
  onSelect?: () => void;
  /** Surface-specific extra line under the identity line. */
  footer?: ReactNode;
  /** Owner hall photo (my halls): the place itself is the identity
   * visual; alt is the hall's one name in the reader's language. */
  photoUrl?: string | null;
}) {
  const identity = hallIdentity(venue, lang, mode);
  const theme = identity.theme;
  const body = (
    <>
      {photoUrl ? (
        // Owner-scoped photo route (cookie auth); plain img so the
        // private bytes never enter the image optimizer.
        <img
          src={photoUrl}
          alt={identity.name}
          className="h-36 w-full object-cover"
          loading="lazy"
        />
      ) : tables ? (
        <div className="p-3" style={{ background: theme.bg }}>
          <SeatMap
            tables={expandTablePreviews(tables)}
            theme={theme}
            features={features}
            compact
            showLegend={false}
          />
        </div>
      ) : (
        // P1-E: no photo and no layout = a thin strip in the
        // hall's own colours, never an empty band pretending
        // to be the place.
        <div className="flex h-2.5" data-hall-colour-strip aria-hidden>
          {[theme.gold, theme.burgundy, theme.ink].map((colour) => (
            <span key={colour} className="block flex-1" style={{ background: colour }} />
          ))}
        </div>
      )}
      <span className="block p-4">
        <span className="block font-serif text-2xl font-semibold">
          <SansDigits text={identity.name} />
        </span>
        <span className="block text-sm" style={{ color: theme.muted }}>
          {identity.city ? <>{identity.city}</> : null}
          {identity.capacity !== null && (
            <>
              {identity.city ? " · " : null}
              {capacityLabel.replace("{count}", String(identity.capacity))}
            </>
          )}
        </span>
        {identity.identityLine && (
          <span
            className="mt-1 block text-sm font-semibold"
            style={{ color: deepGold(theme) }}
          >
            {identity.identityLine}
          </span>
        )}
        {footer}
      </span>
    </>
  );
  const style = {
    borderColor: selected ? theme.gold : `${theme.gold}44`,
    background: theme.surface,
    color: theme.ink,
    boxShadow: selected
      ? `0 0 0 2px ${theme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
      : undefined,
  };
  if (!onSelect) {
    return (
      <article
        data-hall-identity={identity.id}
        className="overflow-hidden rounded-2xl border text-start shadow-sm"
        style={style}
      >
        {body}
      </article>
    );
  }
  return (
    <button
      type="button"
      data-hall-identity={identity.id}
      onClick={onSelect}
      className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
      style={style}
      aria-label={identity.name}
      aria-pressed={selected}
    >
      {body}
    </button>
  );
}
