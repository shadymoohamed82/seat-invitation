/**
 * Organizer save feedback (board Lane 1: save success/failure
 * unmistakable). Defect: a failed dashboard action set the error
 * notice, and NO success path ever cleared it — only a manual
 * dismiss did. A retry that succeeded still showed the stale
 * error, and Dashboard hides "Saved ✓" while a notice stands
 * (`!d.notice && <SavedFeedback/>`), so the organizer could not
 * tell the save had worked. Every action that can set the notice
 * must clear it on success (sibling sweep, F15).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const hook = read("src/components/dashboard/useDashboard.ts");

/** Body of one top-level async function in the hook, up to the next. */
function bodyOf(name: string): string {
  const start = hook.indexOf(`async function ${name}(`);
  expect(start, `${name} exists`).toBeGreaterThan(-1);
  const rest = hook.slice(start + 1);
  const next = rest.search(/\n  \}\n/);
  return next === -1 ? rest : rest.slice(0, next);
}

describe("dashboard notice clears on success, not only on dismiss", () => {
  it.each([
    "patchSettings",
    "guestAction",
    "walkinAction",
    "confirmVipAssign",
    "assignOne",
    "doSwap",
  ])("%s clears a stale error when the retry succeeds", (name) => {
    expect(bodyOf(name)).toContain("setNotice(null)");
  });

  it("applySuggestion replaces the notice even when all seats landed", () => {
    const body = bodyOf("applySuggestion");
    // Unconditional set: null (all seated) clears the stale error;
    // a partial result still reports honestly.
    expect(body).toContain("setNotice(notice)");
    expect(body).not.toContain("if (notice) setNotice(notice)");
  });

  it("patchSettings still records Saved and failures still notice", () => {
    const body = bodyOf("patchSettings");
    expect(body).toContain("setSavedAt(Date.now())");
    // Malformed-200 sweep: failure notice keys on res.ok, so an
    // unreadable success body notices instead of claiming Saved.
    expect(body).toContain("noticeForCode(dict, d.code, res.ok ? 0 : res.status)");
    expect(read("src/components/Dashboard.tsx"))
      .toContain("{!d.notice && <SavedFeedback");
  });
});
