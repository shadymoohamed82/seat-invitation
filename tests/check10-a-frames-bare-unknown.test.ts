import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ar } from "@/lib/i18n/ar";
import { en } from "@/lib/i18n/en";

const read = (p: string) => readFileSync(p, "utf8");
/** Source minus comments, for copy-leak assertions. */
const code = (p: string) =>
  read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/**
 * Check10-A — frames / bare / unknown.
 * Two host frames, one active/focus/touch language; bare
 * /events /halls /invite land somewhere helpful; an unknown
 * event answers once, calmly, with one labelled exit — while
 * deleted/removed/private distinctions stay exactly as distinct
 * as they were. Reused dictionary keys only.
 */
describe("check10-a bare routes land, never bare-404", () => {
  it("/events and /halls land on the organizer home", () => {
    for (const p of ["src/app/events/page.tsx", "src/app/halls/page.tsx"]) {
      expect(existsSync(p), p).toBe(true);
      expect(read(p)).toContain('redirect("/home")');
      // Soft redirect: a future real listing is not cached out.
      expect(read(p)).not.toContain("permanentRedirect");
    }
  });
  it("/invite lands on find-your-invitation, listing nothing", () => {
    const page = read("src/app/invite/page.tsx");
    expect(page).toContain('redirect("/invite/recover")');
    expect(page).not.toContain("permanentRedirect");
    expect(code("src/app/invite/page.tsx")).not.toMatch(/listEvents|getEvent|\bprice\b|\block\b/i);
  });
});

describe("check10-a unknown event: one calm labelled exit", () => {
  const exit = read("src/app/_frame/CalmExit.tsx");
  it("the exit is one shape with exactly one gold next step", () => {
    expect(exit.match(/btn-primary/g)).toHaveLength(1);
    expect(exit).toContain('href="/home"');
    expect(exit).toContain("dict.navOrganizerHome");
    expect(exit).toContain('href="/invite/recover"');
    expect(exit).toContain("dict.recoverTitle");
    // Guest exit: no price, no lock, no host door.
    expect(code("src/app/_frame/CalmExit.tsx")).not.toMatch(/\bprice\b|\block\b|billing|activation/i);
  });
  it("host doors gate unknown server-side, deleted keeps its words", () => {
    for (const p of [
      "src/app/events/[id]/page.tsx",
      "src/app/events/[id]/settings/page.tsx",
      "src/app/events/[id]/duplicate/page.tsx",
      "src/app/events/[id]/open/page.tsx",
    ]) {
      const page = read(p);
      expect(page, p).toContain("resolveUnknownEvent");
      expect(page, p).toContain("<UnknownEventExit");
    }
    for (const p of [
      "src/app/events/[id]/settings/page.tsx",
      "src/app/events/[id]/duplicate/page.tsx",
      "src/app/events/[id]/open/page.tsx",
    ]) {
      expect(read(p), p).toContain("<DeletedEventExit");
    }
    // Transform3: the old guests address redirects into the
    // Guests room; the event page above gates unknown/deleted.
    expect(read("src/app/events/[id]/guests/page.tsx")).toContain(
      "#place-guests",
    );
    // Dashboard deleted still falls through to its DeletedView.
    expect(read("src/app/events/[id]/page.tsx")).not.toContain(
      "<DeletedEventExit",
    );
    // Duplicate/open no longer answer a bare generic 404.
    expect(read("src/app/events/[id]/duplicate/page.tsx")).not.toContain(
      "notFound()",
    );
  });
  it("open funnel: flag off and demo still do not exist", () => {
    const page = read("src/app/events/[id]/open/page.tsx");
    expect(page).toContain("if (!accessFunnelEnabled()) notFound();");
    expect(page).toContain("if (id === DEMO_EVENT_ID) notFound();");
  });
  it("report: unknown and no-access stay indistinguishable", () => {
    const page = read("src/app/events/[id]/report/page.tsx");
    expect(page).toContain("if (!event || !access?.allowed)");
    expect(page).toContain("<CalmExit");
    expect(page).toContain("dict.reportNoAccessTitle");
    expect(page).not.toContain("UnknownEventExit");
  });
  it("invite doors: unknown exits calmly, deleted/removed fall through", () => {
    const general = read("src/app/invite/general/[eventId]/page.tsx");
    expect(general).toContain("<UnknownInviteExit");
    expect(general).toContain("cachedDeletedEvent(eventId)"); // perf slice: per-request deduped read, same fall-through
    expect(general).not.toContain("notFound()");
    const token = read("src/app/invite/[token]/page.tsx");
    expect(token).toContain("<UnknownInviteExit");
    expect(token).toContain("cachedDeletedEventByToken(token)");
    expect(token).toContain("cachedDeletedGuestByToken(token)");
  });
  it("a failed read never masquerades as unknown; demo never gated", () => {
    expect(exit).toContain('kind: "unresolved"');
    expect(exit).toContain("id === DEMO_EVENT_ID");
  });
  it("404 page speaks through the same exit", () => {
    const page = read("src/app/not-found.tsx");
    expect(page).toContain("<CalmExit");
    expect(page).toContain("dict.notFoundBack");
  });
  it("reused keys exist EN+AR and stay language-pure", () => {
    const keys = [
      "brand", "notFoundTitle", "notFoundWhy", "notFoundBack",
      "navOrganizerHome", "eventDeletedTitle", "eventDeletedWhy",
      "yourInvitation", "recoverTitle", "reportNoAccessTitle",
      "reportNoAccessWhat", "homeTitle",
    ] as const;
    for (const key of keys) {
      expect(en[key], key).toBeTruthy();
      expect(ar[key], key).toBeTruthy();
      const strip = (v: string) => v.replace(/\{\w+\}/g, "");
      expect(strip(en[key]), key).not.toMatch(/[؀-ۿ]/);
      expect(strip(ar[key]), key).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe("check10-a two frames, one language", () => {
  const css = read("src/app/globals.css").split("former layer: frame-unify.css")[1].split("former layer:")[0] /* S-A: merged into globals */;
  it("layout imports the unification layer last", () => {
    const layout = read("src/app/layout.tsx");
    // S-A: frame rules merged into globals; identity loads last
    // and restates the five order-winning refinements verbatim.
    expect(layout.indexOf("identity.css")).toBeGreaterThan(
      layout.indexOf("globals.css"),
    );
  });
  it("active = tint + ring + weight + dot in rail, bar and wayfinding", () => {
    expect(css).toContain(".host-rail-item-on::after");
    expect(css).toContain('.host-menu-bar [aria-current="true"]');
    expect(css).toContain('.host-menu-bar [aria-current="true"]::after');
    expect(css).toContain("--frame-dot");
    expect(css).toContain("font-weight: 800");
  });
  it("one focus ring, one touch floor, one mobile bar height", () => {
    expect(css).toContain("--frame-focus");
    expect(css).toContain(".host-rail-item:focus-visible");
    expect(read("src/app/tokens.css")).toContain("--frame-touch: 44px"); // S9
    expect(css).toContain("min-height: var(--host-bar-h, 56px)");
    expect(css).toContain("prefers-reduced-motion");
    // RTL logical, never physical left/right positioning.
    expect(css).not.toMatch(/[{;]\s*(left|right)\s*:/);
  });
});
