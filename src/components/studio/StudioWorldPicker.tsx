"use client";

/**
 * World picker (Design42, hall doc §3.5 S0) — the ONE occasion
 * chooser, serving welcome Q0 and the occasion step (the two
 * hand-rolled grids it replaces are deleted). Each world is its
 * closed OBJECT at real proportion, in its measured 60-30-10
 * palette (occasion-worlds): wedding arch + initials seal,
 * engagement ribbon + knot, birthday candles on their tier,
 * graduation folio + rosette. The host's own name (or that
 * world's sample until typed) and their date sit inside every
 * object, so switching visibly keeps their data — only ritual,
 * palette and typography change. Waheed: emotion first (names
 * inside the object), one distinct element per object, accent
 * ~10% (seal / knot / flames / rosette + selected ring), choice
 * diet (four worlds), calm still objects — no motion, first
 * paint fully visible.
 */
import { useLang } from "@/components/LanguageProvider";
import {
  STUDIO_OCCASIONS,
  type StudioOccasion,
  type StudioOccasionDef,
} from "@/lib/shared/studio-draft";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { formatEventDate } from "@/lib/i18n-client";
import { sealInitials, worldObjectKind } from "./world-picker";
import { radioKeyTarget } from "./studio-flow";

type Palette = (typeof OCCASION_WORLDS)["wedding"]["palette"];

/** The distinct element of each closed object — decoration the
 *  screen reader never meets; the button's name is the occasion. */
function WorldObject({
  occasion,
  palette,
  name,
}: {
  occasion: StudioOccasion;
  palette: Palette;
  name: string;
}) {
  const kind = worldObjectKind(occasion);
  if (kind === "arch-seal") {
    return (
      <span aria-hidden="true" className="relative mx-auto block h-16 w-20">
        <span
          className="absolute inset-x-1 top-0 block h-14 rounded-b-md rounded-t-[999px] border"
          style={{ borderColor: palette.accent, background: palette.soft }}
        />
        <span
          className="absolute bottom-0 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full text-[11px] font-bold"
          style={{ background: palette.accent, color: palette.ground }}
        >
          {sealInitials(name)}
        </span>
      </span>
    );
  }
  if (kind === "ribbon") {
    return (
      <span aria-hidden="true" className="relative block h-16 w-full">
        <span
          className="absolute inset-x-0 top-1/2 block h-4 -translate-y-1/2"
          style={{ background: `linear-gradient(90deg, ${palette.soft}, ${palette.accent}55, ${palette.soft})` }}
        />
        <span
          className="absolute left-1/2 top-1/2 block h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2"
          style={{ borderColor: palette.accent, background: palette.ground }}
        />
      </span>
    );
  }
  if (kind === "candles") {
    return (
      <span aria-hidden="true" className="relative mx-auto block h-16 w-24">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="absolute bottom-4 block w-1.5 rounded-t-full"
            style={{
              insetInlineStart: `${22 + i * 26}px`,
              height: i === 1 ? 34 : 26,
              background: palette.ground,
              border: `1px solid ${palette.accent}`,
            }}
          >
            <span
              className="absolute -top-2.5 left-1/2 block h-2 w-1.5 -translate-x-1/2 rounded-full"
              style={{ background: "var(--brand-gold)" }}
            />
          </span>
        ))}
        <span
          className="absolute inset-x-0 bottom-0 block h-4 rounded-t-lg"
          style={{ background: palette.soft, borderTop: `2px solid ${palette.accent}` }}
        />
      </span>
    );
  }
  // folio: double-rule certificate frame, rosette under the name line
  return (
    <span
      aria-hidden="true"
      className="relative mx-auto flex h-16 w-24 items-end justify-center border pb-2"
      style={{ borderColor: palette.accent, outline: `1px solid ${palette.soft}`, outlineOffset: 3 }}
    >
      <span
        className="flex h-7 w-7 items-center justify-center rounded-full border-2"
        style={{ borderColor: palette.accent }}
      >
        <span
          className="block h-2 w-2 rotate-45"
          style={{ background: palette.accent }}
        />
      </span>
    </span>
  );
}

const NAME_CLASS: Record<StudioOccasion, string> = {
  wedding: "font-script text-[22px] leading-tight",
  engagement: "chrome-title text-lg italic leading-snug",
  birthday: "text-lg font-extrabold leading-snug tracking-tight",
  graduation: "chrome-title text-base font-bold uppercase leading-snug tracking-wide",
};

function WorldCard({
  def,
  active,
  tabbable,
  hostName,
  dateLabel,
  onPick,
}: {
  def: StudioOccasionDef;
  active: boolean;
  tabbable: boolean;
  hostName: string;
  dateLabel: string | null;
  onPick: (id: StudioOccasion) => void;
}) {
  const { dict } = useLang();
  const palette = OCCASION_WORLDS[def.id].palette;
  const shownName = hostName.trim() || dict[def.sampleNameKey];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      tabIndex={tabbable ? 0 : -1}
      data-world-object={worldObjectKind(def.id)}
      onClick={() => onPick(def.id)}
      className="min-h-11 rounded-2xl border p-3 text-center shadow-sm transition-transform hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      style={{
        background: palette.ground,
        color: palette.ink,
        borderColor: active ? palette.accent : palette.soft,
        boxShadow: active ? `0 0 0 2px ${palette.accent}` : undefined,
      }}
    >
      <span
        className="block text-[11px] font-bold uppercase tracking-widest"
        style={{ color: palette.accent }}
      >
        {dict[def.nameKey]}
      </span>
      <span className="mt-2 block">
        <WorldObject occasion={def.id} palette={palette} name={shownName} />
      </span>
      <span className={`mt-2 block break-words ${NAME_CLASS[def.id]}`} dir="auto">
        <bdi>{shownName}</bdi>
      </span>
      <span
        className="mt-1 block text-xs leading-relaxed"
        style={{ color: palette.muted }}
      >
        {dateLabel ?? dict[def.descKey]}
      </span>
    </button>
  );
}

export default function StudioWorldPicker({
  value,
  hostName,
  date,
  onPick,
  label,
}: {
  value: StudioOccasion;
  /** Host-typed names; "" shows each world's sample. */
  hostName: string;
  /** datetime-local draft value; shown inside every object. */
  date: string;
  onPick: (id: StudioOccasion) => void;
  label: string;
}) {
  const { lang } = useLang();
  const activeIndex = Math.max(
    0,
    STUDIO_OCCASIONS.findIndex((d) => d.id === value),
  );
  // WAI-ARIA radio contract: one tab stop, arrows move+select.
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const target = radioKeyTarget(e.key, activeIndex, STUDIO_OCCASIONS.length, lang === "ar");
    if (target === null) return;
    e.preventDefault();
    onPick(STUDIO_OCCASIONS[target].id);
    requestAnimationFrame(() => {
      e.currentTarget
        .querySelectorAll<HTMLButtonElement>('[role="radio"]')
        [target]?.focus();
    });
  }
  const when = date ? new Date(date) : null;
  const dateLabel =
    when && !Number.isNaN(when.getTime()) ? formatEventDate(when, lang) : null;
  return (
    <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {STUDIO_OCCASIONS.map((def) => (
        <WorldCard
          key={def.id}
          def={def}
          active={value === def.id}
          tabbable={value === def.id}
          hostName={hostName}
          dateLabel={dateLabel}
          onPick={onPick}
        />
      ))}
    </div>
  );
}
