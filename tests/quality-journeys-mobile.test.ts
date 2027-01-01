/**
 * Quality journeys (mobile + bilingual): the four real journeys
 * walked in code — new organizer, guest, door team, returning
 * organizer. Every tappable step on those paths is at least 44px,
 * long EN/AR names wrap instead of overflowing a 390px phone,
 * the editor name commits on Enter (not blur-only), and the
 * returning organizer's next step is a real link to the work.
 * Structure/copy/targets only — no live claim.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (p: string) => fs.readFileSync(p, "utf8");

/** className strings on button/a/Link/select/input in a file. */
function tappableClasses(src: string): string[] {
  const out: string[] = [];
  const re =
    /<(button|a|Link|select|input)\b[^>]*?className=(?:"([^"]*)"|\{`([^`]*)`\}|\{"([^"]*)"\})/gs;
  for (const m of src.matchAll(re)) out.push(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}

const SMALL_PAD = /\bpy-(0\.5|1|1\.5|2|2\.5)\b/;
const GUARDED = /btn-secondary|chrome-btn|min-h-11|min-h-\[44|btn-primary|landing-/;

function smallTargets(file: string): string[] {
  return tappableClasses(read(file)).filter(
    (c) => SMALL_PAD.test(c) && !GUARDED.test(c),
  );
}

describe("journey 1 — new organizer: choose, create, editor, share", () => {
  it("template gallery + card targets are 44px", () => {
    expect(smallTargets("src/app/templates/page.tsx")).toEqual([]);
    expect(smallTargets("src/components/templates/TemplateLiveCard.tsx")).toEqual([]);
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    // Design transformation 2026-12-22: start is a bordered
    // 44px pill (not a quiet link); the guest action is the
    // whole miniature. Pin both actions' targets by name.
    expect(card).toMatch(/data-world-action="start"\s+className="template-start btn-secondary"/); // 48px system secondary
    expect(card).toMatch(/data-world-action="guest"\s+className="block"/); // Coherence36: guest action is the whole catalogue depiction
    const gallery = read("src/app/templates/page.tsx");
    // Persona switch + footer + halls sample: quiet, but tappable.
    expect(gallery).not.toContain('className="quiet-link font-semibold"');
    expect(gallery).toContain("world-panel-sample inline-flex min-h-11");
  });

  it("creation chips and assumption controls are 44px", () => {
    expect(smallTargets("src/components/new-event/DefaultChips.tsx")).toEqual([]);
    expect(smallTargets("src/components/new-event/AssumptionChips.tsx")).toEqual([]);
    const chips = read("src/components/new-event/AssumptionChips.tsx");
    expect(chips).toContain("min-h-11 min-w-11");
  });

  it("created handover: long event name wraps, links/fields 44px", () => {
    const panel = read("src/components/new-event/CreatedPanel.tsx");
    expect(panel).toContain("break-words");
    expect(panel).toContain("[overflow-wrap:anywhere]");
    expect(smallTargets("src/components/new-event/CreatedPanel.tsx")).toEqual([]);
  });

  it("editor name commits on Enter, not blur only (save trap)", () => {
    const editor = read("src/components/settings/InvitationEditor.tsx");
    expect(editor).toContain('e.key === "Enter"');
    expect(editor).toContain("currentTarget.blur()");
    expect(editor).toContain("onBlur={saveName}");
  });
});

describe("journey 2 — guest: invitation, RSVP, confirmation", () => {
  it("decline / change-seat / retry are 44px, not bare text", () => {
    expect(smallTargets("src/components/invite/InviteScreen.tsx")).toEqual([]);
    expect(smallTargets("src/components/invite/ConfirmStep.tsx")).toEqual([]);
    const screen = read("src/components/invite/InviteScreen.tsx");
    expect(screen).toContain("min-h-11");
    expect(screen).not.toContain('className="mt-4 text-sm underline opacity-70"');
    const confirm = read("src/components/invite/ConfirmStep.tsx");
    expect(confirm).not.toContain('className="mt-4 w-full text-sm underline opacity-70"');
  });

  it("occasion music button matches the wedding 44px guard", () => {
    const occasion = read("src/components/invite/OccasionCeremony.tsx");
    expect(occasion).toContain("btn-secondary fixed bottom-4");
  });

  it("confirmation card: long event/venue names wrap at 390px", () => {
    const card = read("src/components/invite/EntryCard.tsx");
    // Invite35 chrome ticket: guest name is extrabold sans (no
    // wedding script on the entry card), still wrapping anywhere.
    expect(card).toContain("break-words font-extrabold tracking-tight leading-tight [overflow-wrap:anywhere]");
    expect(card).not.toContain("font-script");
  });
});

describe("journey 3 — door team: link, PIN, scan/manual, offline", () => {
  it("door actions are 44px (close, still-outside, retry, exits)", () => {
    expect(smallTargets("src/components/door/door-guest-sections.tsx")).toEqual([]);
    expect(smallTargets("src/components/door/door-shell.tsx")).toEqual([]);
    expect(smallTargets("src/features/door/door-picker.tsx")).toEqual([]);
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).not.toContain('className="font-semibold underline"');
    const picker = read("src/features/door/door-picker.tsx");
    expect(picker).not.toContain('className="font-semibold underline"');
  });

  it("long guest/event names wrap instead of pushing the close button off", () => {
    const guest = read("src/components/door/door-guest-sections.tsx");
    expect(guest).toContain("min-w-0 break-words");
    expect(guest).toContain("[overflow-wrap:anywhere]");
    const scan = read("src/components/door/door-scan-sections.tsx");
    expect(scan).toContain("break-words");
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).toContain("[overflow-wrap:anywhere]");
  });
});

describe("journey 4 — returning organizer: home, event, replies", () => {
  it("home card: long name/venue wrap; next step links to the work", () => {
    const card = read("src/app/home/EventCard.tsx");
    expect(card).toContain("[overflow-wrap:anywhere]");
    expect(card).toContain("data-home-next-step");
    expect(card).toContain("#place-guests");
    expect(card).not.toContain("/guests`");
    expect(card).toContain("min-h-11");
  });

  it("replies/share actions are 44px (approve, remind, WhatsApp)", () => {
    expect(smallTargets("src/components/dashboard/ApprovalQueue.tsx")).toEqual([]);
    expect(smallTargets("src/components/guests/GuestListSection.tsx")).toEqual([]);
    expect(smallTargets("src/components/dashboard/ShareLinkSheet.tsx")).toEqual([]);
  });
});
