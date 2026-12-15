import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";

// Wedding card and sample ceremony must name the SAME hall: the
// card copy (worldWeddingVenue) and the ceremony venue both derive
// from the Grand Hall identity record. CI244: an identity round
// built on an older tree overwrote the i18n files and silently
// reverted the venue to Palm Court — this pin names the exact
// strings in both languages so that overwrite fails loudly.
describe("wedding sample venue — one source", () => {
  it("card venue matches the Grand Hall identity in both languages", () => {
    const grand = HALL_IDENTITIES.find((h) => h.id === "grand-hall")!;
    expect(getDict("en").worldWeddingVenue).toBe(`${grand.nameEN}, ${grand.cityEN}`);
    expect(getDict("ar").worldWeddingVenue).toBe(`${grand.nameAR}، ${grand.cityAR}`);
  });

  it("card venue is exactly the Grand Hall, never Palm Court", () => {
    expect(getDict("en").worldWeddingVenue).toBe("The Grand Hall, Cairo");
    expect(getDict("ar").worldWeddingVenue).toBe("القاعة الكبرى، القاهرة");
    expect(getDict("en").worldWeddingVenue).not.toContain("Palm Court");
    expect(getDict("ar").worldWeddingVenue).not.toContain("بالم كورت");
  });

  it("sample ceremony derives its venue from the grand-hall identity", () => {
    const ceremony = readFileSync(
      join(process.cwd(), "src/components/invite/WeddingSampleCeremony.tsx"),
      "utf8",
    );
    expect(ceremony).toContain('h.id === "grand-hall"');
    expect(ceremony).not.toContain("Palm Court");
  });
});

// The other CI242 copy values, pinned so a stale-tree i18n
// overwrite (the CI244 root cause) cannot revert them silently.
describe("CI242 copy values survive i18n overwrites", () => {
  it("pins homeTitle and nightBegins* in both languages", () => {
    expect(getDict("en").homeTitle).toBe("My events");
    expect(getDict("ar").homeTitle).toBe("فعالياتي");
    expect(getDict("en").nightBeginsIn).toBe("The night begins in {days} days");
    expect(getDict("en").nightBeginsTomorrow).toBe("The night begins tomorrow");
    expect(getDict("en").nightBeginsTonight).toBe("The night begins tonight");
    expect(getDict("ar").nightBeginsIn).toBe("الليلة بتبدأ بعد {days} يوم");
    expect(getDict("ar").nightBeginsTomorrow).toBe("الليلة بتبدأ بكرة");
    expect(getDict("ar").nightBeginsTonight).toBe("الليلة بتبدأ النهاردة");
  });

  it("pins arrival / deleted / reserved copy in both languages", () => {
    expect(getDict("en").noCheckInsYet).toBe("No one has arrived yet");
    expect(getDict("ar").noCheckInsYet).toBe("لم يصل أحد بعد");
    expect(getDict("en").eventDeletedTitle).toBe("This event no longer exists");
    expect(getDict("ar").eventDeletedTitle).toBe("هذه المناسبة لم تعد موجودة");
    expect(getDict("en").heldForYou).toBe("Reserved for you");
    expect(getDict("ar").heldForYou).toBe("محجوز لك");
  });
});
