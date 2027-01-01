"use client";

/**
 * Visible-default chips (Wave 3 Slice 2, W3-02): the creation
 * form's live setup as chips the host can tap to change — hall,
 * meals, links, seat picks, door. Replaces the read-only summary
 * line under the preset grid: a default the host can see AND flip
 * before creating is never a silent default. Starter rows render
 * the same labels read-only (TemplateRow, via defaultChipsFor).
 */
import type { Dict } from "@/lib/i18n-client";
import {
  defaultChipsFor,
  type DefaultChipInput,
  type DefaultChipKey,
} from "@/lib/shared/default-chips";

export default function DefaultChips({
  input,
  dict,
  gold,
  onToggle,
}: {
  input: DefaultChipInput;
  dict: Dict;
  gold: string;
  /** Tap a chip to flip that setting; absent = read-only chips. */
  onToggle?: (key: DefaultChipKey) => void;
}) {
  const chips = defaultChipsFor(input, dict);
  return (
    <div className="mt-3">
      <p className="text-sm font-semibold">{dict.defaultChipsTitle}</p>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label={dict.defaultChipsTitle}>
        {chips.map((chip) => (
          <li key={chip.key}>
            {onToggle ? (
              <button
                type="button"
                data-chip={chip.key}
                onClick={() => onToggle(chip.key)}
                className="btn-secondary rounded-full border px-3 py-1.5 text-sm font-semibold"
                style={{ borderColor: `${gold}88` }}
              >
                {chip.label}
              </button>
            ) : (
              <span
                data-chip={chip.key}
                className="inline-block rounded-full border px-3 py-1.5 text-sm font-semibold"
                style={{ borderColor: `${gold}88` }}
              >
                {chip.label}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
