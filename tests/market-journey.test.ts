/**
 * Market-readiness slice B — organizer + individual self-serve
 * journey: register → create → edit → publish → operate.
 *
 * Launch blockers fixed here, each pinned:
 * 1. Publish was unreachable (funnel page, zero links to it).
 *    Entry now exists on dashboard, home card and created panel —
 *    flag-gated, draft-only, no price on the entry itself.
 * 2. Register intent was lost at every sign-in wall (template
 *    pick, hall builder, team invite landed on generic home).
 *    safeNextPath preserves intent, refuses open redirects.
 * 3. Create collapsed ACCOUNT_REQUIRED / DRAFT_LIMIT into a
 *    generic error — the two walls a self-serve host hits first.
 * 4. Couple occasions (engagement/katb-kitab/henna) were hidden
 *    from their own weddings door; birthday & co. had no named
 *    entry from the journey surface.
 * 5. Confirmation-only hosts were forced a door-PIN checklist.
 * Flags stay OFF: every new entry hides while its flag is off.
 * Guests/door never import any of this (no price/lock/registration).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import {
  publishHrefFor,
  safeNextPath,
  signInHref,
} from "@/lib/shared/self-serve-journey";
import {
  filterStartersForPersona,
  personaForStarterId,
  personaStarterIds,
} from "@/lib/shared/persona-front-door";
import { listBuiltinTemplates } from "@/features/templates";
import { noticeForCode } from "@/lib/error-ui";

const read = (p: string) => readFileSync(p, "utf8");

describe("publish is reachable, flag-gated and draft-only", () => {
  it("href exists only while the funnel is on and the event is a draft", () => {
    expect(
      publishHrefFor({ funnelEnabled: true, eventId: "e1", isDraft: true }),
    ).toBe("/events/e1/open");
    expect(
      publishHrefFor({ funnelEnabled: false, eventId: "e1", isDraft: true }),
    ).toBeNull();
    expect(
      publishHrefFor({ funnelEnabled: true, eventId: "e1", isDraft: false }),
    ).toBeNull();
    expect(
      publishHrefFor({ funnelEnabled: true, eventId: "", isDraft: true }),
    ).toBeNull();
  });

  it("dashboard, home card and created panel all carry the entry", () => {
    expect(read("src/components/Dashboard.tsx")).toContain(
      "<PublishDraftBanner",
    );
    expect(read("src/app/events/[id]/page.tsx")).toContain("getDraftHooks");
    expect(read("src/app/events/[id]/page.tsx")).toContain(
      "accessFunnelEnabled()",
    );
    expect(read("src/app/home/EventCard.tsx")).toContain("data-publish-draft");
    expect(read("src/app/home/page.tsx")).toContain("listUnpublishedDrafts");
    expect(read("src/components/new-event/CreatedPanel.tsx")).toContain(
      "data-publish-draft",
    );
    // No price on any publish entry surface.
    for (const p of [
      "src/components/dashboard/PublishDraftBanner.tsx",
      "src/app/home/EventCard.tsx",
    ]) {
      expect(read(p), p).not.toMatch(/PRICING|pricePreview|\$\d/);
    }
  });
});

describe("register intent survives the sign-in wall", () => {
  it("same-site intent paths are honoured", () => {
    for (const ok of [
      "/events/new?template=builtin-birthday",
      "/halls/new",
      "/team?invite=abc",
      "/home",
    ]) {
      expect(safeNextPath(ok)).toBe(ok);
    }
    expect(signInHref("/halls/new")).toBe(
      "/home?next=%2Fhalls%2Fnew#signin",
    );
    expect(signInHref(null)).toBe("/home#signin");
  });

  it("open redirects and API paths are refused", () => {
    for (const bad of [
      "https://evil.example/phish",
      "//evil.example/phish",
      "/\\evil.example",
      "/api/events",
      "/api",
      "events/new",
      "",
      null,
      undefined,
      `/${"x".repeat(600)}`,
    ]) {
      expect(safeNextPath(bad as string | null)).toBeNull();
    }
  });

  it("every wall preserves intent; home honours it after auth", () => {
    expect(read("src/components/TemplatePicker.tsx")).toContain("signInHref(");
    expect(read("src/app/halls/new/page.tsx")).toContain(
      'signInHref("/halls/new")',
    );
    expect(read("src/app/team/page.tsx")).toContain("signInHref(");
    const home = read("src/app/home/page.tsx");
    expect(home).toContain("safeNextPath");
    expect(home).toContain("redirect(nextPath)");
    expect(read("src/app/home/HomeSignInForm.tsx")).toContain(
      "router.push(nextPath)",
    );
  });
});

describe("create honours the server's named refusal", () => {
  it("ACCOUNT_REQUIRED and DRAFT_LIMIT have their own honest copy", () => {
    expect(noticeForCode(en, "ACCOUNT_REQUIRED", 403).title).toBe(
      en.errAccountRequiredTitle,
    );
    expect(noticeForCode(en, "DRAFT_LIMIT", 403).title).toBe(
      en.errDraftLimitTitle,
    );
    expect(noticeForCode(ar, "ACCOUNT_REQUIRED", 403).title).toBe(
      ar.errAccountRequiredTitle,
    );
  });

  it("the create submit reads the code and the form offers recovery", () => {
    const actions = read(
      "src/components/new-event/new-event-create-actions.ts",
    );
    expect(actions).toContain("noticeForCode(dict, code, res.status)");
    const details = read("src/components/new-event/EventDetails.tsx");
    expect(details).toContain('error.code === "ACCOUNT_REQUIRED"');
    expect(details).toContain('error.code === "DRAFT_LIMIT"');
    expect(details).toContain("signInHref(");
  });
});

describe("occasions are discoverable in their own world", () => {
  it("weddings world = the couple's four occasions, lead first", () => {
    expect(personaStarterIds("weddings")).toEqual([
      "builtin-wedding",
      "builtin-engagement",
      "builtin-katb-kitab",
      "builtin-henna",
    ]);
    const visible = filterStartersForPersona(
      "weddings",
      listBuiltinTemplates(),
    ).map((t) => t.id);
    expect(visible).toEqual(personaStarterIds("weddings"));
    // Separation holds: no other persona bleeds in.
    for (const foreign of [
      "builtin-annual-dinner",
      "builtin-conference",
      "builtin-standing-reception",
      "builtin-birthday",
    ]) {
      expect(visible).not.toContain(foreign);
    }
    expect(personaStarterIds("conferences")).toEqual(["builtin-conference"]);
    expect(personaStarterIds("companies")).toEqual(["builtin-annual-dinner"]);
    expect(personaStarterIds("halls")).toEqual([]);
  });

  it("arriving with an occasion starter focuses that starter", () => {
    expect(personaForStarterId("builtin-engagement")).toBe("weddings");
    const page = read("src/app/events/new/page.tsx");
    expect(page).toContain("personaForStarterId(template)");
    expect(page).toContain("focusStarterKey={focusStarterKey}");
  });

  it("journey surface names every occasion and links the gallery", () => {
    expect(en.journeyStepChooseWhat).toMatch(/birthday/i);
    expect(en.journeyStepChooseWhat).toMatch(/engagement/i);
    expect(ar.journeySeeAllOccasions).not.toMatch(/[A-Za-z]/);
    // Simplify2: journey links the one Create (occasions inside).
    expect(read("src/components/SelfServeJourney.tsx")).toContain(
      'href="/studio"',
    );
  });
});

describe("confirmation-only operate: no forced door module", () => {
  it("simple shape gets the calm note, not the PIN checklist", () => {
    const door = read("src/components/dashboard/DoorSetupChecklist.tsx");
    expect(door).toContain("simpleConfirmation");
    expect(door).toContain("doorSimpleWhat");
    // The real checklist still exists for events that run a door.
    expect(door).toContain("doorSetupStep1");
    expect(read("src/components/Dashboard.tsx")).toContain(
      "isSimpleConfirmation({",
    );
    for (const dict of [en, ar]) {
      expect(dict.doorSimpleTitle.length).toBeGreaterThan(3);
      expect(dict.doorSimpleWhat.length).toBeGreaterThan(20);
    }
    expect(ar.doorSimpleWhat).not.toMatch(/[A-Za-z]/);
  });
});

describe("constants: flags off, guest/door clean, nothing auto-sends", () => {
  it("guest and door surfaces import none of the journey machinery", () => {
    for (const p of [
      "src/app/invite/[token]/page.tsx",
      "src/app/invite/general/[eventId]/page.tsx",
      "src/app/door/page.tsx",
      "src/app/checkin/page.tsx",
    ]) {
      expect(read(p), p).not.toMatch(
        /publishHrefFor|safeNextPath|PublishDraftBanner|data-publish-draft/,
      );
    }
  });

  it("new copy carries no price, lock or registration pressure", () => {
    for (const key of [
      "journeySeeAllOccasions",
      "doorSimpleTitle",
      "doorSimpleWhat",
      "doorSimpleSettingsLink",
    ] as const) {
      expect(en[key], key).not.toMatch(/\$\d|lock|register/i);
      expect(ar[key], key).not.toMatch(/\$\d/);
      expect(ar[key], key).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe("wedding invitation look (Shady 2026-12-14 priority)", () => {
  it("default general link is an invitation, not a form first", () => {
    const form = read("src/components/GeneralLinkForm.tsx");
    expect(form).toContain("<InvitationMasthead");
    expect(form).toContain("!filmPhase");
    const masthead = read("src/components/invite/InvitationMasthead.tsx");
    // Names hero, their words, date block, countdown, one verb.
    expect(masthead).toContain("cordiallyInvited");
    expect(masthead).toContain("event.inviteText");
    expect(masthead).toContain("FilmCountdown");
    expect(masthead).toContain('replyHref = "#rsvp"'); // Coherence36 sample may pass null
    expect(masthead).toContain("invitationReplyVerb");
    // No trailing-separator date line, no venue thumbnail strip.
    expect(form).not.toContain('· {venue ? venueName(venue, lang) : ""}');
  });

  it("film is the invitation: names inside it, no duplicated masthead", () => {
    const film = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(film).toContain("EnvelopeSkeleton");
    // Calm countdown: days/hours/minutes, no ticking seconds.
    expect(film).not.toContain("filmCountdownSeconds }");
    expect(read("src/components/invite/InviteScreen.tsx")).toContain(
      "!filmPhase",
    );
    // Lost-link never reads as the page while sealed/loading.
    // Slice A: openingClosed = film envelope OR wedding ceremony seal.
    expect(read("src/components/GeneralLinkForm.tsx")).toContain(
      "{!openingClosed && repliesOpen && (", // lifecycle L3: recovery link only while replies open
    );
  });

  it("reply verb copy is pure in both languages", () => {
    // Invite35 chapter voice, exact both languages.
    expect(en.invitationReplyVerb).toBe("Tell us — are you coming?");
    expect(ar.invitationReplyVerb).toBe("قولولنا جايين؟");
    expect(ar.invitationReplyVerb).not.toMatch(/[A-Za-z]/);
  });
});
