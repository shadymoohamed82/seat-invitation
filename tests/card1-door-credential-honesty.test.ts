import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const s = readFileSync("src/components/dashboard/DoorCredentialPanel.tsx", "utf8");
describe("card1 door credential save honesty (Night room)", () => {
  it("revoke only clears the link after a confirmed DELETE", () => {
    const revoke = s.slice(s.indexOf("async function revoke"), s.indexOf("async function savePin"));
    expect(revoke).toContain("if (!res.ok)");
    expect(revoke.indexOf("if (!res.ok)")).toBeLessThan(revoke.indexOf("setDoorLink(null)"));
  });
  it("create / revoke / PIN failures surface the shared notice, never silence", () => {
    expect(s).toContain("noticeForCode");
    expect(s).toContain("<ErrorNotice");
    // offline/unreachable is a failure too, in all three actions
    expect(s.match(/catch \{/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
    expect(s).toContain("noticeForCode(dict, undefined, 0)");
  });
  it("PIN saved claim stays gated on res.ok", () => {
    const pin=s.slice(s.indexOf("async function savePin"));
    expect(pin.indexOf("if (!res.ok)")).toBeLessThan(pin.indexOf("setSaved(true)"));
  });
});
