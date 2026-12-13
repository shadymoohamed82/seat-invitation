/**
 * Guest filter/search logic (Details Wave 2, slice D-a) — pure leaf.
 *
 * Pins the Screen F contract before any UI exists: status chips are a
 * partition (counts sum to All), meal/table/group options exist only
 * when the data does (seatless / no-meal events hide them), Arabic
 * search forgives ة/ه, ي/ى, hamza forms, diacritics and digit script,
 * phone search forgives format (+20 / 0020 / leading 0 / spaces /
 * Arabic-Indic digits), the filter opens on All, and URL state
 * round-trips without trusting hand-typed params.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_GUEST_FILTER,
  decodeGuestFilterParams,
  encodeGuestFilterParams,
  filterGuests,
  guestFilterOptions,
  guestStatusBucket,
  guestStatusCounts,
  isGuestFilterActive,
  normalizeSearchText,
  type FilterableGuest,
  type GuestFilter,
} from "@/lib/shared/guest-filter";

function guest(partial: Partial<FilterableGuest>): FilterableGuest {
  return {
    name: "Guest",
    phone: null,
    group: null,
    meal: null,
    status: "INVITED",
    source: "private",
    approved: true,
    seats: [],
    ...partial,
  };
}

const filter = (partial: Partial<GuestFilter>): GuestFilter => ({
  ...DEFAULT_GUEST_FILTER,
  ...partial,
});

const names = (guests: FilterableGuest[]) => guests.map((g) => g.name);

describe("status buckets — a partition that sums to All", () => {
  const guests = [
    guest({ name: "Awaiting A" }),
    guest({ name: "Awaiting B" }),
    guest({ name: "Confirmed", status: "CONFIRMED" }),
    guest({ name: "Declined", status: "DECLINED" }),
    guest({ name: "Arrived", status: "ARRIVED" }),
    // General-link registration writes INVITED + approved=false; that
    // guest is "needs approval", never also "awaiting".
    guest({ name: "Waiting approval", source: "general", approved: false }),
    guest({ name: "Approved general", source: "general", approved: true }),
  ];

  it("assigns exactly one bucket per guest", () => {
    expect(guests.map(guestStatusBucket)).toEqual([
      "awaiting",
      "awaiting",
      "confirmed",
      "declined",
      "arrived",
      "needs-approval",
      "awaiting",
    ]);
  });

  it("chip counts sum to All", () => {
    const counts = guestStatusCounts(guests);
    expect(counts.all).toBe(7);
    expect(
      counts.awaiting +
        counts.confirmed +
        counts.declined +
        counts.arrived +
        counts["needs-approval"],
    ).toBe(counts.all);
    expect(counts["needs-approval"]).toBe(1);
  });

  it("opens on All: the default filter returns everyone, in order", () => {
    expect(DEFAULT_GUEST_FILTER.status).toBe("all");
    expect(names(filterGuests(guests, DEFAULT_GUEST_FILTER))).toEqual(
      names(guests),
    );
    expect(isGuestFilterActive(DEFAULT_GUEST_FILTER)).toBe(false);
  });

  it("each chip returns only its bucket", () => {
    expect(names(filterGuests(guests, filter({ status: "awaiting" })))).toEqual([
      "Awaiting A",
      "Awaiting B",
      "Approved general",
    ]);
    expect(
      names(filterGuests(guests, filter({ status: "needs-approval" }))),
    ).toEqual(["Waiting approval"]);
    expect(names(filterGuests(guests, filter({ status: "arrived" })))).toEqual([
      "Arrived",
    ]);
  });
});

describe("Arabic-tolerant search", () => {
  const guests = [
    guest({ name: "فاطمة الزهراء" }),
    guest({ name: "علي حسن" }),
    guest({ name: "إبراهيم أحمد" }),
    guest({ name: "محمد حسن" }),
    guest({ name: "يوسف كريم" }),
    guest({ name: "مسؤول العلاقات" }),
    guest({ name: "José García" }),
    guest({ name: "Sara Mohamed" }),
  ];
  const find = (q: string) => names(filterGuests(guests, filter({ query: q })));

  it("folds ة/ه and ي/ى both ways", () => {
    expect(find("فاطمه")).toEqual(["فاطمة الزهراء"]);
    expect(find("على")).toEqual(["علي حسن"]);
    expect(find("علي")).toEqual(["علي حسن"]);
  });

  it("folds hamza-on-alef and strips diacritics and tatweel", () => {
    expect(find("ابراهيم")).toEqual(["إبراهيم أحمد"]);
    expect(find("أَحْمَد")).toEqual(["إبراهيم أحمد"]);
    expect(find("محمـــد")).toEqual(["محمد حسن"]);
  });

  it("folds Persian keyboard variants ی/ک", () => {
    expect(find("یوسف")).toEqual(["يوسف كريم"]);
    expect(find("کريم")).toEqual(["يوسف كريم"]);
  });

  it("finds hamza-seat variants (مسؤول / مسئول / مسوول)", () => {
    expect(find("مسئول")).toEqual(["مسؤول العلاقات"]);
    expect(find("مسوول")).toEqual(["مسؤول العلاقات"]);
  });

  it("multi-word queries match in any order, AND across words", () => {
    expect(find("حسن محمد")).toEqual(["محمد حسن"]);
    expect(find("محمد علي")).toEqual([]);
  });

  it("Latin names: case and diacritics forgiven", () => {
    expect(find("jose")).toEqual(["José García"]);
    expect(find("SARA")).toEqual(["Sara Mohamed"]);
  });

  it("empty / whitespace query is All", () => {
    expect(filterGuests(guests, filter({ query: "   " }))).toHaveLength(8);
  });

  it("ranks exact and word-prefix matches before substring matches", () => {
    const ranked = [
      guest({ name: "Abdelrahman" }),
      guest({ name: "Rahman Ali" }),
      guest({ name: "Rahman" }),
    ];
    expect(names(filterGuests(ranked, filter({ query: "rahman" })))).toEqual([
      "Rahman",
      "Rahman Ali",
      "Abdelrahman",
    ]);
  });

  it("one-edit fallback only when nothing matches literally", () => {
    expect(find("محمذ")).toEqual(["محمد حسن"]);
    // A literal match exists, so no fuzzy neighbours are added.
    expect(find("حسن")).toEqual(["علي حسن", "محمد حسن"]);
  });

  it("normalizeSearchText is the one folding definition", () => {
    expect(normalizeSearchText("  فَاطِمَة  ")).toBe("فاطمه");
    expect(normalizeSearchText("José-٢")).toBe("jose 2");
  });
});

describe("phone search — any format the host types", () => {
  const guests = [
    guest({ name: "Mohamed", phone: "+201001234567" }),
    guest({ name: "Mona", phone: "01098765432" }),
    guest({ name: "No Phone", phone: null }),
  ];
  const find = (q: string) => names(filterGuests(guests, filter({ query: q })));

  it("matches +20, 0020, leading 0, spaces and dashes", () => {
    expect(find("+20 100 123 4567")).toEqual(["Mohamed"]);
    expect(find("00201001234567")).toEqual(["Mohamed"]);
    expect(find("0100-123-4567")).toEqual(["Mohamed"]);
    expect(find("01001234567")).toEqual(["Mohamed"]);
  });

  it("matches Arabic-Indic digits and partial numbers", () => {
    expect(find("٠١٠٠١٢٣٤٥٦٧")).toEqual(["Mohamed"]);
    expect(find("1234567")).toEqual(["Mohamed"]);
    expect(find("98765")).toEqual(["Mona"]);
  });

  it("a stored local number is found by its international form", () => {
    expect(find("+20 109 876 5432")).toEqual(["Mona"]);
  });

  it("name + phone fragment narrow together", () => {
    const mixed = [
      guest({ name: "محمد حسن", phone: "+201001234567" }),
      guest({ name: "محمد علي", phone: "+201112223334" }),
    ];
    expect(
      names(filterGuests(mixed, filter({ query: "محمد 0100" }))),
    ).toEqual(["محمد حسن"]);
  });
});

describe("meal / table / group filters and options", () => {
  const guests = [
    guest({
      name: "A",
      status: "CONFIRMED",
      meal: "Chicken",
      group: "Work",
      seats: [{ tableLabel: "Table 2" }],
    }),
    guest({
      name: "B",
      status: "CONFIRMED",
      meal: "Beef",
      group: "Family",
      seats: [{ tableLabel: "Table 10" }, { tableLabel: "Table 2" }],
    }),
    guest({ name: "C", meal: null, group: "Work", seats: [] }),
  ];

  it("filters combine (status + meal + group + table)", () => {
    expect(
      names(
        filterGuests(
          guests,
          filter({ status: "confirmed", meal: "Chicken", group: "Work" }),
        ),
      ),
    ).toEqual(["A"]);
    expect(names(filterGuests(guests, filter({ table: "Table 2" })))).toEqual([
      "A",
      "B",
    ]);
    expect(
      names(filterGuests(guests, filter({ meal: "chicken" }))),
    ).toEqual(["A"]);
  });

  it("options carry faceted counts (other filters applied, own cleared)", () => {
    const options = guestFilterOptions(
      guests,
      filter({ status: "confirmed", meal: "Chicken" }),
      { mealOptions: ["Chicken", "Beef"], hasHall: true },
    );
    expect(options.meals).toEqual([
      { value: "Chicken", count: 1 },
      { value: "Beef", count: 1 },
    ]);
    expect(options.tables).toEqual([
      { value: "Table 2", count: 1 },
      { value: "Table 10", count: 0 },
    ]);
    expect(options.groups).toEqual([
      { value: "Family", count: 0 },
      { value: "Work", count: 1 },
    ]);
  });

  it("seatless event hides the table filter; no-meal hides meal", () => {
    const seatless = guestFilterOptions(guests, DEFAULT_GUEST_FILTER, {
      mealOptions: [],
      hasHall: false,
    });
    expect(seatless.tables).toBeNull();
    expect(seatless.meals).toBeNull();
    expect(seatless.groups).not.toBeNull();
  });

  it("no data, no filter: empty guests hide every secondary filter", () => {
    const options = guestFilterOptions([], DEFAULT_GUEST_FILTER, {});
    expect(options).toEqual({ meals: null, tables: null, groups: null });
  });

  it("meal options come from the event, even before anyone chose", () => {
    const options = guestFilterOptions([guest({ name: "X" })], DEFAULT_GUEST_FILTER, {
      mealOptions: ["Chicken", "Beef"],
    });
    expect(options.meals).toEqual([
      { value: "Chicken", count: 0 },
      { value: "Beef", count: 0 },
    ]);
  });
});

describe("URL state encode/decode", () => {
  it("default filter encodes to nothing (clean URL, opens on All)", () => {
    expect(encodeGuestFilterParams(DEFAULT_GUEST_FILTER)).toBe("");
    expect(decodeGuestFilterParams("")).toEqual(DEFAULT_GUEST_FILTER);
  });

  it("round-trips a full filter, Arabic query included", () => {
    const full = filter({
      query: "فاطمه",
      status: "awaiting",
      meal: "Chicken",
      table: "Table 2",
      group: "Work",
    });
    expect(decodeGuestFilterParams(encodeGuestFilterParams(full))).toEqual(full);
  });

  it("never trusts hand-typed params", () => {
    const decoded = decodeGuestFilterParams(
      new URLSearchParams("status=bogus&q=%20%20&meal="),
    );
    expect(decoded).toEqual(DEFAULT_GUEST_FILTER);
    expect(
      decodeGuestFilterParams({ status: "arrived", q: ["mona", "x"] }),
    ).toEqual(filter({ status: "arrived", query: "mona" }));
  });

  it("isGuestFilterActive sees any dimension", () => {
    expect(isGuestFilterActive(filter({ query: "mona" }))).toBe(true);
    expect(isGuestFilterActive(filter({ group: "Work" }))).toBe(true);
    expect(isGuestFilterActive(filter({ query: "  " }))).toBe(false);
  });
});
