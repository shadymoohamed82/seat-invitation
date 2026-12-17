"use client";

/**
 * Assumption chips (ATLAS W2-09) — "Check the map" shows every
 * detail the twin will draw as an editable chip: understood (the
 * host said it) or assumed (we filled it in). Editing or removing
 * a chip goes through changeSpec, so the map redraws instantly;
 * an edited chip becomes understood — the host has now said it.
 * Replaces the read-only understood list, which silently omitted
 * stage / entrance / screen / auction / head table / mixed groups.
 */
import type { Dict } from "@/lib/i18n-client";
import {
  hallAssumptionChips,
  assumptionEditPatch,
  assumptionRemovePatch,
  type AssumptionChip,
} from "@/lib/shared/hall-assumptions";
import type { HallSpec, HallSpecField, ParsedVenueDescription } from "@/lib/shared/venue-parsing";

function chipLabel(chip: AssumptionChip, dict: Dict): string {
  switch (chip.field) {
    case "roundTables": return dict.layoutRound;
    case "seatsPerRound": return dict.seatsPerRound;
    case "longTables": return dict.longTablesLabel;
    case "seatsPerLong": return dict.seatsPerLong;
    case "squareTables": return dict.editorFormSquareTables;
    case "seatsPerSquare": return dict.editorFormSeatsPerSquare;
    case "ovalTables": return dict.editorFormOvalTables;
    case "seatsPerOval": return dict.editorFormSeatsPerOval;
    case "vipTables": return dict.vipTablesLabel;
    case "danceFloor": return dict.danceFloor;
    case "headTable": return dict.chipHeadTable;
    case "stagePosition": return dict.stage;
    case "screen": return dict.featureScreen;
    case "auctionArea": return dict.featureAuction;
    case "entrancePosition": return dict.entrance;
    case "tableGroups": return dict.chipTableGroups;
  }
}

function positionLabel(value: string, dict: Dict): string {
  return value === "front" ? dict.chipPositionFront
    : value === "back" ? dict.chipPositionBack
    : value === "left" ? dict.chipPositionLeft
    : value === "right" ? dict.chipPositionRight
    : dict.chipPositionCentre;
}

export default function AssumptionChips({
  parsed,
  spec,
  dict,
  gold,
  dark,
  onPatch,
}: {
  parsed: ParsedVenueDescription;
  spec: HallSpec;
  dict: Dict;
  gold: string;
  dark: boolean;
  /** Apply a spec patch and mark the field host-confirmed. */
  onPatch: (field: HallSpecField, patch: Partial<HallSpec>) => void;
}) {
  const chips = hallAssumptionChips(parsed, spec);
  const edit = (chip: AssumptionChip, value: number | boolean | string) => {
    const patch = assumptionEditPatch(spec, chip.field, value);
    if (patch) onPatch(chip.field, patch);
  };
  const remove = (chip: AssumptionChip) => {
    const patch = assumptionRemovePatch(spec, chip.field);
    if (patch) onPatch(chip.field, patch);
  };
  const fieldInk = dark ? undefined : "#3B2A1E";
  return (
    <div>
      <h2 className="font-serif text-xl font-semibold">{dict.assumptionChipsTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.assumptionChipsHint}</p>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label={dict.assumptionChipsTitle}>
        {chips.map((chip) => {
          const label = chipLabel(chip, dict);
          return (
            <li
              key={chip.field}
              data-chip={chip.field}
              data-kind={chip.kind}
              className="flex min-h-11 items-center gap-2 rounded-full border py-1.5 pe-2 ps-3 text-sm"
              style={{
                borderColor: chip.kind === "assumed" ? gold : `${gold}55`,
                borderStyle: chip.kind === "assumed" ? "dashed" : "solid",
              }}
            >
              <span className="font-semibold">{label}</span>
              {chip.control === "count" && (
                <span className="flex items-center gap-1">
                  <button type="button" aria-label={`${label} −`}
                    disabled={(chip.value as number) <= (chip.min ?? 0)}
                    onClick={() => edit(chip, (chip.value as number) - 1)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-2 py-0.5 font-bold disabled:opacity-40"
                    style={{ borderColor: `${gold}88` }}>−</button>
                  <strong dir="ltr" className="min-w-6 text-center">{chip.value}</strong>
                  <button type="button" aria-label={`${label} +`}
                    disabled={(chip.value as number) >= (chip.max ?? 99)}
                    onClick={() => edit(chip, (chip.value as number) + 1)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-2 py-0.5 font-bold disabled:opacity-40"
                    style={{ borderColor: `${gold}88` }}>+</button>
                </span>
              )}
              {chip.control === "seats" && (
                <select aria-label={label} value={chip.value as number}
                  onChange={(e) => edit(chip, Number(e.target.value))}
                  className="min-h-11 rounded-full border bg-white px-2 py-0.5 text-sm"
                  style={{ borderColor: `${gold}66`, color: fieldInk }}>
                  {(chip.options ?? []).map((o) => (
                    <option key={String(o)} value={o}>{o}</option>
                  ))}
                </select>
              )}
              {chip.control === "position" && (
                <select aria-label={label} value={chip.value as string}
                  onChange={(e) => edit(chip, e.target.value)}
                  className="min-h-11 rounded-full border bg-white px-2 py-0.5 text-sm"
                  style={{ borderColor: `${gold}66`, color: fieldInk }}>
                  {(chip.options ?? []).map((o) => (
                    <option key={String(o)} value={o}>{positionLabel(String(o), dict)}</option>
                  ))}
                </select>
              )}
              {chip.control === "toggle" && (
                <button type="button" aria-pressed={chip.value as boolean}
                  aria-label={label}
                  onClick={() => edit(chip, !(chip.value as boolean))}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-2 py-0.5 font-bold"
                  style={{ borderColor: `${gold}88` }}>
                  {chip.value ? "✓" : "—"}
                </button>
              )}
              {chip.control === "groups" && <strong dir="ltr">{chip.value}</strong>}
              <span className={chip.kind === "understood" ? "text-xs font-semibold" : "text-xs font-bold opacity-80"}>
                {chip.kind === "understood" ? dict.understood : dict.assumed}
              </span>
              {chip.removable && (
                <button type="button" aria-label={`${dict.chipRemove}: ${label}`}
                  onClick={() => remove(chip)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-2 py-0.5 text-xs font-semibold"
                  style={{ borderColor: `${gold}88` }}>
                  ×
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
