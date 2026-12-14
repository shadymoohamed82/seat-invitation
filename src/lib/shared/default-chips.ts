/**
 * Visible-default chips (Wave 3 Slice 2, atlas W3-02 / audit T1):
 * every setup default a starter or preset fills in is named as a
 * chip the host can see before creating — hall, meals, link mode,
 * seat-pick mode, door mode. No silent defaults: the inverse
 * choices (no hall, no meals, general link, name-list door) are
 * chips too, in the same words, so a weaker default can never hide.
 *
 * Pure leaf (client-safe): the starter row, the creation form's
 * live summary and the tests all derive from this one function, so
 * the card, the chips and the real defaults cannot drift apart.
 * A pick chip exists only when seats can actually be picked (a
 * hall with seating on) — the Wave 1 preview truth rule.
 */
import { formatNeedsCount, type Dict } from "@/lib/i18n-client";

export type DefaultChipKey = "hall" | "seating" | "meals" | "link" | "pick" | "door";

export interface DefaultChip {
  key: DefaultChipKey;
  label: string;
}

export interface DefaultChipInput {
  hall: boolean;
  seatingOff?: boolean;
  mealCount: number;
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
  doorMode: "qr" | "name-list";
  /** Wedding vocabulary (Shady 2026-12-13): one link for all guests;
   *  a private link the host chooses instead reads per household. */
  household?: boolean;
  /** Occasion vocabulary: name-list data is a simple confirmation,
   *  nothing to show — without wedding household link wording. */
  confirmationOnly?: boolean;
}

export function defaultChipsFor(input: DefaultChipInput, dict: Dict): DefaultChip[] {
  const chips: DefaultChip[] = [
    {
      key: "hall",
      label: !input.hall
        ? dict.chipHallNone
        : input.seatingOff
          ? dict.chipSeatingOff
          : dict.chipHallRound,
    },
    {
      key: "meals",
      // Count with the correct singular (Step 9 item 2): "1 meal" /
      // "وجبة واحدة", never "1 meals"; zero keeps the No-meals line.
      label:
        input.mealCount > 0
          ? formatNeedsCount(
              input.mealCount,
              dict.eventTypeSummaryMealsOne,
              dict.eventTypeSummaryMeals,
            )
          : dict.eventTypeSummaryNoMeals,
    },
    {
      key: "link",
      label:
        input.linkMode === "general"
          ? input.household
            ? dict.chipLinksWeddingOne
            : dict.chipLinksGeneral
          : input.household
            ? dict.chipLinksPrivateHousehold
            : dict.chipLinksPrivate,
    },
  ];
  // Persona-true combinations (Shady 2026-12-14): hall view and
  // seating are separate dials — a hall guests only LOOK at (twin +
  // 3D, nothing to pick) is first-class, named on its own chip.
  if (input.hall) {
    chips.push({
      key: "seating",
      label: input.seatingOff ? dict.chipHallViewOnly : dict.chipSeatingPick,
    });
  }
  if (input.hall && !input.seatingOff) {
    chips.push({
      key: "pick",
      label: input.pickMode === "approval" ? dict.chipPickApproval : dict.chipPickInstant,
    });
  }
  chips.push({
    key: "door",
    // Wedding vocabulary: name-list data is the confirmation-only
    // default — no QR, a simple confirmation (isSimpleConfirmation).
    label:
      input.doorMode === "qr"
        ? dict.chipDoorQr
        : input.household || input.confirmationOnly
          ? dict.chipConfirmationOnly
          : dict.chipDoorNameList,
  });
  return chips;
}
