/**
 * R2-6 — share sheet + link vocabulary (DESIGN §1.4/§4.3).
 * Issued URL shapes never change; every share surface labels the
 * link by role; secrets/tokens never reach analytics or the
 * masked display; /checkin is a 308 to /door preserving params;
 * deputy/host banners are role-true; general/door recovery links
 * carry the event phone context.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  accessRoleBanner,
  buildShareLink,
  maskShareLink,
  recoverHref,
  SHARE_LINK_ROLES,
  shareLinkCopyKeys,
} from "@/lib/shared/share-link";
import { doorRedirectTarget } from "@/lib/shared/door-route";
import { redactAnalyticsUrl } from "@/lib/shared/analytics-url";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const ORIGIN = "https://seat-invitation.vercel.app";
const SECRET = "s3cr3t-host-value-must-not-leak";
const TOKEN = "guest-token-must-not-leak";

describe("issued link shapes are unchanged", () => {
  it("host and deputy keep /events/<id>?host=<secret>", () => {
    expect(buildShareLink("host", ORIGIN, { eventId: "ev1", secret: SECRET })).toBe(
      `${ORIGIN}/events/ev1?host=${SECRET}`,
    );
    expect(buildShareLink("deputy", ORIGIN, { eventId: "ev1", secret: SECRET })).toBe(
      `${ORIGIN}/events/ev1?host=${SECRET}`,
    );
  });
  it("guest-private keeps /invite/<token>, general /invite/general/<id>, door /door?event=<id>", () => {
    expect(buildShareLink("guest-private", ORIGIN, { token: TOKEN })).toBe(
      `${ORIGIN}/invite/${TOKEN}`,
    );
    expect(buildShareLink("general", ORIGIN, { eventId: "ev1" })).toBe(
      `${ORIGIN}/invite/general/ev1`,
    );
    expect(buildShareLink("door", ORIGIN, { eventId: "ev1" })).toBe(
      `${ORIGIN}/door?event=ev1`,
    );
  });
  it("encodes ids/secrets so a crafted value cannot inject params", () => {
    expect(buildShareLink("door", ORIGIN, { eventId: "ev1&pin=1234" })).toBe(
      `${ORIGIN}/door?event=ev1%26pin%3D1234`,
    );
  });
});

describe("role vocabulary exists in both languages, pure", () => {
  it("every role has label/opens/never copy in EN and AR", () => {
    for (const role of SHARE_LINK_ROLES) {
      const keys = shareLinkCopyKeys(role);
      for (const key of [keys.label, keys.opens, keys.never]) {
        expect(en[key], `en.${key}`).toBeTruthy();
        expect(ar[key], `ar.${key}`).toBeTruthy();
        expect(ar[key]).toMatch(/[\u0600-\u06FF]/);
      }
    }
  });
  it("host and deputy are labelled differently", () => {
    expect(en[shareLinkCopyKeys("host").label]).not.toBe(
      en[shareLinkCopyKeys("deputy").label],
    );
  });
});

describe("secrets never leak", () => {
  it("masked display hides host/deputy secret and guest token, keeps shape", () => {
    const host = maskShareLink("host", buildShareLink("host", ORIGIN, { eventId: "ev1", secret: SECRET }));
    expect(host).not.toContain(SECRET);
    expect(host).toContain("/events/ev1?host=");
    const guest = maskShareLink("guest-private", buildShareLink("guest-private", ORIGIN, { token: TOKEN }));
    expect(guest).not.toContain(TOKEN);
    expect(guest).toContain("/invite/");
  });
  it("analytics redaction strips every share link's credential", () => {
    const links = [
      buildShareLink("host", ORIGIN, { eventId: "ev1", secret: SECRET }),
      buildShareLink("deputy", ORIGIN, { eventId: "ev1", secret: SECRET }),
      buildShareLink("guest-private", ORIGIN, { token: TOKEN }),
      buildShareLink("general", ORIGIN, { eventId: "ev1" }),
      buildShareLink("door", ORIGIN, { eventId: "ev1" }),
      `${ORIGIN}${recoverHref("ev1")}`,
    ];
    for (const link of links) {
      const redacted = redactAnalyticsUrl(link);
      expect(redacted).not.toContain(SECRET);
      expect(redacted).not.toContain(TOKEN);
      expect(redacted).not.toContain("ev1");
    }
  });
});

describe("/checkin → 308 /door preserving params", () => {
  it("redirect target preserves event and other params, encoded", () => {
    expect(doorRedirectTarget({ event: "ev1" })).toBe("/door?event=ev1");
    expect(doorRedirectTarget({})).toBe("/door");
    expect(doorRedirectTarget({ event: "ev1", x: "a&pin=1" })).toBe(
      "/door?event=ev1&x=a%26pin%3D1",
    );
  });
  it("the page uses permanentRedirect (308), not redirect (307)", () => {
    const src = readFileSync(join(process.cwd(), "src/app/checkin/page.tsx"), "utf8");
    expect(src).toContain("permanentRedirect");
    expect(src).not.toMatch(/\bredirect\(/);
  });
});

describe("deputy/host banner on open", () => {
  it("deputy sees deputy banner, host sees host label, demo/public none", () => {
    expect(accessRoleBanner("deputy", false)).toBe("deputy");
    expect(accessRoleBanner("host", false)).toBe("host");
    expect(accessRoleBanner("host", true)).toBeNull();
    expect(accessRoleBanner(null, false)).toBeNull();
    expect(accessRoleBanner(undefined, false)).toBeNull();
  });
});

describe("recovery phone-context links", () => {
  it("carries event + phone path, encoded", () => {
    expect(recoverHref("ev1")).toBe("/invite/recover?event=ev1&have=phone");
    expect(recoverHref("ev 1&x")).toBe("/invite/recover?event=ev%201%26x&have=phone");
  });
  it("general-link and door surfaces link there with event context", () => {
    const general = readFileSync(join(process.cwd(), "src/components/GeneralLinkForm.tsx"), "utf8");
    const door = readFileSync(join(process.cwd(), "src/components/door/door-shell.tsx"), "utf8");
    expect(general).toContain("recoverHref(eventId)");
    expect(door).toContain("recoverHref(eventId)");
  });
});

describe("share sheet is used by all five roles", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  it("host+deputy in HostAccessPanel, private+general in LinksPanel; door shares nothing bare (Ready-A)", () => {
    const host = read("src/components/dashboard/HostAccessPanel.tsx");
    expect(host).toContain('role="host"');
    expect(host).toContain('role="deputy"');
    const links = read("src/components/dashboard/LinksPanel.tsx");
    expect(links).toContain('role="guest-private"');
    expect(links).toContain('role="general"');
    // Ready-A: the bare door link opens nothing since Security A,
    // so the checklist must NOT share it; it routes to creating
    // the credential door link in Settings instead.
    const door = read("src/components/dashboard/DoorSetupChecklist.tsx");
    expect(door).not.toContain('role="door"');
    expect(door).toContain("#night-pin"); // Transform4
  });
  it("HostAccessPanel Tier 1 loading: label kept, hairline, no bare Loading", () => {
    const host = read("src/components/dashboard/HostAccessPanel.tsx");
    expect(host).not.toContain("dict.loading");
    expect(host).toContain("PendingHairline");
    expect(host).toContain("aria-busy");
  });
  it("no automatic sending: sheet has no fetch/send, WhatsApp is a plain link", () => {
    const sheet = read("src/components/dashboard/ShareLinkSheet.tsx");
    expect(sheet).not.toContain("fetch(");
    expect(sheet).toContain("whatsappHref");
  });
});
