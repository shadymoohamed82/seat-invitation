"use client";

/**
 * Small form fields (Wave 6 P2 split of NewEventForm.tsx) — the
 * "understood" row and the stepper / select fields of the structured
 * custom-hall form. Borders wear the caller's venue-theme accent
 * (theme.gold — gold only where the venue/occasion is gold); with
 * no accent they fall back to the neutral chrome line, never a
 * hardcoded gold.
 */
export function UnderstoodRow({
  label,
  value,
  understood,
  dict,
}: {
  label: string;
  value: string;
  understood: boolean;
  dict: { assumed: string; understood: string };
}) {
  return (
    <li className="flex items-center justify-between gap-2">
      <span>
        {label}: <strong dir="ltr">{value}</strong>
      </span>
      <span className={understood ? "font-semibold" : "opacity-60"}>
        {understood ? dict.understood : dict.assumed}
      </span>
    </li>
  );
}

export function StepperField({
  label,
  value,
  min,
  max,
  onChange,
  accent,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  /** Venue-theme accent for the stepper borders (hex). */
  accent?: string;
}) {
  const borderColor = accent ? `${accent}88` : "var(--chrome-line-strong)";
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      <span className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="min-h-11 min-w-11 rounded-full border px-3 py-1.5 text-sm font-bold disabled:opacity-40"
          style={{ borderColor }}
          aria-label={`${label} −1`}
        >
          −
        </button>
        <span className="min-w-8 text-center font-bold" dir="ltr">{value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="min-h-11 min-w-11 rounded-full border px-3 py-1.5 text-sm font-bold disabled:opacity-40"
          style={{ borderColor }}
          aria-label={`${label} +1`}
        >
          +
        </button>
      </span>
    </label>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  dark,
  accent,
}: {
  label: string;
  value: number;
  options: number[];
  onChange: (v: number) => void;
  /** Venue-theme accent for the field border (hex). */
  accent?: string;
  /** F-A (v2.24): the select is a white field on a themed panel —
      it keeps the page's ink in light mode, not the venue's (see
      StepDescribe's fieldInk). Dark mode inherits (the .bg-white
      override darkens the field, light ink reads on it). */
  dark?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
        style={{
          borderColor: accent ? `${accent}66` : "var(--chrome-line-strong)",
          color: dark ? undefined : "#3B2A1E",
        }}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
