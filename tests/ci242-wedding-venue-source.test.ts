import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";

// Wedding card and sample ceremony must name the SAME hall: the
// card copy (worldWeddingVenue) and the ceremony venue both derive
// from the Grand Hall identity record.
describe("wedding sample venue — one source", () => {
  it("card venue matches the Grand Hall identity in both languages", () => {
    const grand = HALL_IDENTITIES.find((h) => h.id === "grand-hall")!;
    expect(getDict("en").worldWeddingVenue).toBe(`${grand.nameEN}, ${grand.cityEN}`);
    expect(getDict("ar").worldWeddingVenue).toBe(`${grand.nameAR}، ${grand.cityAR}`);
  });
});
