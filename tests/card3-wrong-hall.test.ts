import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("wrong-hall door guidance", () => {
  it("routes emit WRONG_HALL code", () => {
    expect(read("src/app/api/checkin/route.ts")).toContain('"WRONG_HALL"');
    expect(read("src/app/api/checkin/manual/route.ts")).toContain('"WRONG_HALL"');
  });
  it("door clients show dedicated notice", () => {
    expect(read("src/components/door/use-door-submit.ts")).toContain("wrongHallTitle");
    expect(read("src/components/door/use-door-guest-actions.ts")).toContain("wrongHallTitle");
  });
  it("dict parity EN/AR", () => {
    expect(read("src/lib/i18n/en.ts")).toContain("wrongHallTitle");
    expect(read("src/lib/i18n/ar.ts")).toContain("wrongHallTitle");
  });
});
