/**
 * Slice A (worlds-editor): editor preview = real invitation,
 * one plain manual send step. Truth rules: preview claimed
 * exact only once saved; the one link offered only when it
 * truly opens; private/closed get plain words, never a dead
 * link; sending is the host's tap, never automatic.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { editorGuestEntry } from "@/lib/shared/editor-guest-entry";

const read = (p: string) => fs.readFileSync(p, "utf8");
const base = { saveState: "saved" as const, variant: "wedding" as const };

describe("editor guest entry state", () => {
  it("general + open is the only shareable state", () => {
    const e = editorGuestEntry({ ...base, linkMode: "general", generalOpen: true }, "en");
    expect(e.state).toBe("general-open");
    expect(e.shareable).toBe(true);
    expect(e.truth).toContain("exactly what your relatives open");
    expect(e.line).toContain("nothing is sent for you");
  });

  it("general but closed never offers the dead link", () => {
    const e = editorGuestEntry({ ...base, linkMode: "general", generalOpen: false }, "en");
    expect(e.state).toBe("general-closed");
    expect(e.shareable).toBe(false);
    expect(e.line).toContain("will not reach the invitation");
  });

  it("private links point to the guest list, not one link", () => {
    const e = editorGuestEntry({ ...base, linkMode: "private", generalOpen: true }, "en");
    expect(e.state).toBe("private");
    expect(e.shareable).toBe(false);
    expect(e.line).toContain("guest list");
  });

  it("unknown link mode claims nothing shareable", () => {
    const e = editorGuestEntry({ ...base, linkMode: null }, "en");
    expect(e.state).toBe("unknown");
    expect(e.shareable).toBe(false);
  });

  it("preview truth qualifies saving and failed saves", () => {
    const saving = editorGuestEntry(
      { ...base, saveState: "saving", linkMode: "general", generalOpen: true }, "en");
    expect(saving.truth).toContain("once it says saved");
    expect(saving.truth).not.toContain("exactly");
    const failed = editorGuestEntry(
      { ...base, saveState: "failed", linkMode: "general", generalOpen: true }, "en");
    expect(failed.truth).toContain("previous version");
  });

  it("occasion words say guests, wedding words say relatives", () => {
    const occ = editorGuestEntry(
      { saveState: "saved", variant: "occasion", linkMode: "general", generalOpen: true }, "en");
    expect(occ.truth).toContain("your guests open");
    expect(occ.heading).toContain("your guests");
  });

  it("film off is named plainly, film on adds no ghost line", () => {
    const off = editorGuestEntry(
      { ...base, linkMode: "general", generalOpen: true, filmOff: true }, "en");
    expect(off.filmOffLine).toContain("plain invitation");
    const on = editorGuestEntry(
      { ...base, linkMode: "general", generalOpen: true, filmOff: false }, "en");
    expect(on.filmOffLine).toBeNull();
  });

  it("copy is language-pure in both languages", () => {
    for (const lang of ["en", "ar"] as const) {
      for (const variant of ["wedding", "occasion"] as const) {
        for (const linkMode of ["general", "private"]) {
          const e = editorGuestEntry(
            { saveState: "failed", variant, linkMode, generalOpen: false, filmOff: true },
            lang,
          );
          const all = [e.truth, e.heading, e.line, e.filmOffLine, e.openRealLabel].join(" ");
          if (lang === "ar") expect(all).not.toMatch(/[A-Za-z]/);
          else expect(all).not.toMatch(/[؀-ۿ]/);
        }
      }
    }
  });
});

describe("editor shell wiring (source guards)", () => {
  const shell = read("src/components/settings/InvitationEditorShell.tsx");
  const panel = read("src/components/settings/EditorGuestEntry.tsx");

  it("shell renders truth line in both previews and the send panel", () => {
    expect(shell.match(/EditorPreviewTruth/g)?.length).toBeGreaterThanOrEqual(3);
    expect(shell).toContain("<EditorGuestEntry");
    expect(shell).toContain("previewEvent?.linkMode");
    expect(shell).toContain("filmOff={!occasion && !film.enabled}");
  });

  it("saving state starts at the edit, not after the debounce", () => {
    const schedule = shell.slice(shell.indexOf("const scheduleSave"));
    expect(schedule.indexOf('setSaveState("saving")'))
      .toBeLessThan(schedule.indexOf("setTimeout"));
  });

  it("send actions are manual anchors/copy only — no auto-send", () => {
    expect(panel).toContain("https://wa.me/?text=");
    expect(panel).toContain('target="_blank"');
    expect(panel).toContain("data-editor-open-real");
    expect(panel).not.toMatch(/fetch\(|hostFetch|method:\s*"POST"/);
    // Share actions exist only behind the shareable gate.
    expect(panel.indexOf("entry.shareable ?")).toBeLessThan(
      panel.indexOf("data-editor-open-real"));
  });

  it("private and closed doors go to real routes", () => {
    expect(panel).toContain("/guests`");
    expect(panel).toContain("#links`");
    expect(panel).toContain('entry.state === "unknown") return null');
  });
});
