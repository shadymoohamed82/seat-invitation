import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/components/identity33/identity.module.css");
const general = read("src/components/GeneralLinkForm.tsx");

describe("Identity33 Lane C — one identity, guest/hall/door/mascot/AI", () => {
  it("scope re-points the one primary contract at vivid, all states", () => {
    expect(css).toContain("--id33-primary: var(--vivid)");
    expect(css).toContain(".scope :global(.btn-primary)");
    expect(css).toContain("background: var(--id33-primary-hover)");
    expect(css).toContain("outline: 3px solid var(--id33-primary-text)");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain('html[dir="rtl"]');
    expect(css).not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("every owned surface root carries the scope", () => {
    for (const p of [
      "src/components/InviteFlow.tsx",
      "src/components/invite/InviteFlowStates.tsx",
      "src/components/invite/GuestViewSample.tsx",
      "src/app/invite/recover/page.tsx",
      "src/components/door/door-shell.tsx",
      "src/features/door/door-picker.tsx",
      "src/app/templates/sample/[key]/page.tsx",
      "src/components/templates/SamplePreview.tsx",
      "src/features/ai-assistant/panel.tsx",
      "src/features/ai-assistant/icon.tsx",
    ]) {
      expect(read(p), p).toContain("identity.scope");
    }
    // Coherence36: dead-end roots live once in the shared state
    // frame (identity scope there), general form keeps its own.
    expect(general).toContain("identity.scope");
    expect(read("src/components/invite/InviteFlowStates.tsx")).toContain("identity.scope");
  });

  it("GeneralLink: no hardcoded hex, chrome grammar, vivid submit", () => {
    expect(general).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(general).not.toContain("replyOnAccent");
    // Invite35 union: selected = ink + vivid tint, submit vivid.
    expect(general).toContain("selectedChoice");
    expect(general).toContain("night-cta-gold");
    expect(general).not.toContain("btn-primary");
    // Occasion accent survives inside: marker/border/eyebrow only.
    expect(general).toContain("replyAccent");
    expect(general).toContain("var(--chrome-bg)");
  });

  it("door hairlines neutral, danger token, 3D viewpoint vivid state", () => {
    for (const p of [
      "src/components/door/door-shell.tsx",
      "src/components/door/door-guest-sections.tsx",
      "src/components/door/door-scan-sections.tsx",
      "src/features/door/door-picker.tsx",
    ]) {
      expect(read(p), p).not.toContain("--gold-hairline");
    }
    expect(read("src/features/door/door-picker.tsx")).not.toContain("text-red-800");
    // Design40: active viewpoint wears the venue ink (one vivid
    // per screen belongs to the page primary, not the toolbar).
    expect(read("src/components/hall3d/Hall3DView.tsx")).toContain(
      "{ borderColor: theme.ink, background: theme.ink, color: theme.surface }",
    );
  });

  it("content hierarchy: dead-end states keep toggles + a next step", () => {
    const states = read("src/components/invite/InviteFlowStates.tsx");
    expect(general).toContain("DeletedInviteScreen");
    expect(states).toContain("dict.eventDeletedWhy");
    expect(states).toContain("{dict.brand}");
    expect(states).toContain("<ThemeToggle />");
    expect(states).toContain("<LanguageToggle />");
    // Platform headings bold sans; ceremony serif voices untouched.
    expect(read("src/app/invite/recover/page.tsx")).toContain("font-extrabold");
    expect(read("src/features/door/door-picker.tsx")).toContain("font-extrabold");
    expect(read("src/components/mascot/SeatMascot.tsx")).toContain(
      'fill="var(--vivid)"',
    );
  });
});
