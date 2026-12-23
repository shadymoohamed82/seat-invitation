/**
 * Silent-load siblings — SettingsForm / TeamPanel, second sweep.
 *
 * The first sweep (tests/silent-load-failures.test.ts) made a failed
 * load say so with a retry. This sweep covers the siblings that
 * still presented empty / false-success / stuck state:
 *  - a 200 with a malformed shape crashing mid-load (stuck busy,
 *    partial form, no notice) instead of the load-failed retry;
 *  - an approvals sub-load whose shape is wrong reading as "0
 *    pending" while the pick-mode dial stays actionable on that lie;
 *  - TeamPanel detail loads racing across a workspace switch, so
 *    one team's members/events stand under another team;
 *  - stale state surviving recovery/switch: mutation error after a
 *    successful retry, another team's invite link, a "Copied" that
 *    never copied, an invite link built from a missing path.
 *
 * jsdom + mocked hostFetch/fetch, same pattern as
 * tests/silent-load-failures.test.ts. Cannot prove a real browser
 * load failure — that is the live EN/AR mobile pass.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { readFileSync } from "node:fs";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({
  hostFetch: hostFetchMock,
  getHostSecret: () => null,
  withHost: (p: string) => p,
  csrfHeaders: () => ({}),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
type JsdomWindow = Window & { close(): void };
type JsdomModule = {
  JSDOM: new (html?: string, options?: Record<string, unknown>) => { window: JsdomWindow };
};
const JSDOM_SPECIFIER = "js" + "dom";
const jsdomMod = (await import(/* @vite-ignore */ JSDOM_SPECIFIER).catch(
  () => null,
)) as JsdomModule | null;
if (!jsdomMod) throw new Error("jsdom is required for this test file");
const dom = new jsdomMod.JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3107/events/e1",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const SettingsForm = (await import("@/components/SettingsForm")).default;
const TeamPanel = (await import("@/app/team/TeamPanel")).default;

const fail = () =>
  Promise.resolve({ ok: false, status: 500, json: async () => ({}) });
const ok = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}
function render(node: React.ReactNode, lang: "en" | "ar" = "en") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(LanguageProvider, {
        initialLang: lang,
        initialDict: getDict(lang),
        children: node,
      }),
    );
  });
  return {
    container,
    cleanup() {
      act(() => root.unmount());
      container.remove();
    },
  };
}
function buttonByText(container: HTMLElement, text: string) {
  return [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text,
  );
}
const retryButton = (c: HTMLElement) => buttonByText(c, getDict("en").tryAgain);

beforeEach(() => {
  hostFetchMock.mockReset();
});

const baseEvent = {
  name: "Annual dinner",
  date: "2027-01-01T19:00:00.000Z",
  numbersDeadline: null,
  pickMode: "approval",
  doorMode: "qr",
  approvalExpectation: "",
  autoApproveClean: false,
  venueId: "v1",
  mealOptions: [],
  mealOptionsAr: [],
  inviteText: "",
  customQuestions: [],
  themeOverride: null,
  eventType: "company",
  deadlineDisposition: "decline",
  walkinPolicy: "host-decides",
  hallSections: null,
};
const settingsPayload = (event: unknown) => ({
  event,
  host: true,
  tables: [{ id: "t1", seats: [] }],
  layoutLocked: false,
  venue: null,
  pickerVenues: [],
  stats: { meals: {}, arrived: 0 },
  guests: [],
});

describe("SettingsForm malformed 200", () => {
  it("is the load-failed retry, not a crash/stuck skeleton; retry recovers", async () => {
    let calls = 0;
    hostFetchMock.mockImplementation(() => {
      calls += 1;
      // First 200 is missing the arrays the form maps over.
      return calls === 1
        ? ok(settingsPayload({ ...baseEvent, mealOptions: undefined, customQuestions: undefined }))
        : ok(settingsPayload(baseEvent));
    });
    const { container, cleanup } = render(
      React.createElement(SettingsForm, { eventId: "e1", room: "home" }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").loadFailedTitle);
      const btn = retryButton(container);
      expect(btn, "Try again button").toBeTruthy();
      expect(btn!.disabled).toBe(false);
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(getDict("en").loadFailedTitle);
      const inputs = [...container.querySelectorAll("input")].map((i) => i.value);
      expect(inputs).toContain("Annual dinner");
    } finally {
      cleanup();
    }
  });

  it("approvals shape wrong is unknown — notice shown, pick-mode dial not actionable on a false zero; retry restores it", async () => {
    let approvalsCalls = 0;
    hostFetchMock.mockImplementation((path: string) => {
      if (path.includes("/approvals")) {
        approvalsCalls += 1;
        return approvalsCalls === 1
          ? ok({ holdRequests: "nope" })
          : ok({ holdRequests: [{ id: "h1" }] });
      }
      return ok(settingsPayload(baseEvent));
    });
    const { container, cleanup } = render(
      React.createElement(SettingsForm, { eventId: "e1", room: "guests" }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").loadFailedTitle);
      // The dial acts on the pending count; unknown count = no dial.
      expect(container.textContent).not.toContain(getDict("en").dialTitle);
      const btn = retryButton(container);
      expect(btn).toBeTruthy();
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(getDict("en").loadFailedTitle);
      expect(container.textContent).toContain(getDict("en").dialTitle);
    } finally {
      cleanup();
    }
  });
});

describe("TeamPanel malformed 200", () => {
  it("workspaces shape wrong is the load-failed retry, not a crash or empty teams; retry recovers", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        if (path === "/api/team/workspaces") {
          calls += 1;
          return calls === 1
            ? ok({ workspaces: "nope", myEvents: [] })
            : ok({
                workspaces: [{ id: "w1", name: "Team One", role: "owner" }],
                myEvents: [],
              });
        }
        return ok({ members: [], events: [] });
      }),
    );
    const { container, cleanup } = render(
      React.createElement(TeamPanel, { dict: getDict("en"), inviteToken: null }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").loadFailedTitle);
      expect(container.textContent).not.toContain(getDict("en").teamEmpty);
      const btn = retryButton(container);
      expect(btn).toBeTruthy();
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(getDict("en").loadFailedTitle);
      expect(container.textContent).toContain("Team One");
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("detail shape wrong is the detail retry, not a crash or 'no events'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        if (path === "/api/team/workspaces")
          return ok({
            workspaces: [{ id: "w1", name: "Team One", role: "owner" }],
            myEvents: [],
          });
        return ok({ members: "nope", events: [] });
      }),
    );
    const { container, cleanup } = render(
      React.createElement(TeamPanel, { dict: getDict("en"), inviteToken: null }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").loadFailedTitle);
      expect(container.textContent).not.toContain(getDict("en").teamNoEvents);
      expect(retryButton(container)).toBeTruthy();
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});

describe("TeamPanel races and stale state", () => {
  it("a slow detail load for the previous team never stands under the newly selected team", async () => {
    const deferred = new Map<string, (v: unknown) => void>();
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) => {
        if (path === "/api/team/workspaces")
          return ok({
            workspaces: [
              { id: "w1", name: "Team One", role: "owner" },
              { id: "w2", name: "Team Two", role: "owner" },
            ],
            myEvents: [],
          });
        return new Promise((resolve) => deferred.set(path, resolve as never));
      }),
    );
    const { container, cleanup } = render(
      React.createElement(TeamPanel, { dict: getDict("en"), inviteToken: null }),
    );
    try {
      await flush();
      // w1 detail in flight; switch to w2 before it lands.
      const two = [...container.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Team Two"),
      );
      expect(two).toBeTruthy();
      await act(async () => two!.click());
      await flush();
      // w2 lands first…
      await act(async () => {
        deferred.get("/api/team/workspaces/w2")!(
          await ok({ members: [], events: [{ id: "e2", name: "GalaTwo", date: "2027-01-01" }] }),
        );
      });
      await flush();
      expect(container.textContent).toContain("GalaTwo");
      // …then the stale w1 response lands late and must be ignored.
      await act(async () => {
        deferred.get("/api/team/workspaces/w1")!(
          await ok({ members: [], events: [{ id: "e1", name: "GalaOne", date: "2027-01-01" }] }),
        );
      });
      await flush();
      expect(container.textContent).toContain("GalaTwo");
      expect(container.textContent).not.toContain("GalaOne");
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("successful retry clears the stale mutation error", async () => {
    let listCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === "/api/team/workspaces" && init?.method === "POST") return fail();
        if (path === "/api/team/workspaces") {
          listCalls += 1;
          return listCalls === 1
            ? fail()
            : ok({ workspaces: [], myEvents: [] });
        }
        return ok({ members: [], events: [] });
      }),
    );
    const { container, cleanup } = render(
      React.createElement(TeamPanel, { dict: getDict("en"), inviteToken: null }),
    );
    try {
      await flush();
      expect(container.textContent).toContain(getDict("en").loadFailedTitle);
      // A mutation fails too — its error banner appears.
      const input = container.querySelector("input")!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype, "value",
        )!.set!;
        setter.call(input, "New team");
        input.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
      const create = buttonByText(container, getDict("en").teamCreateAction);
      await act(async () => create!.click());
      await flush();
      expect(container.textContent).toContain(getDict("en").teamError);
      // Retry the load; success clears both failures.
      const btn = retryButton(container);
      await act(async () => btn!.click());
      await flush();
      expect(container.textContent).not.toContain(getDict("en").loadFailedTitle);
      expect(container.textContent).not.toContain(getDict("en").teamError);
      expect(container.textContent).toContain(getDict("en").teamEmpty);
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("invite link from one team never shows under another; missing invitePath is an error, not an 'undefined' link; failed copy is not 'Copied'", async () => {
    let inviteCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path === "/api/team/workspaces")
          return ok({
            workspaces: [
              { id: "w1", name: "Team One", role: "owner" },
              { id: "w2", name: "Team Two", role: "owner" },
            ],
            myEvents: [],
          });
        if (path.endsWith("/invites") && init?.method === "POST") {
          inviteCalls += 1;
          return inviteCalls === 1 ? ok({ invitePath: "/team?invite=abc" }) : ok({});
        }
        return ok({
          members: [{ accountId: "a1", role: "owner", joinedAt: "2026-01-01", isSelf: true }],
          events: [],
        });
      }),
    );
    const { container, cleanup } = render(
      React.createElement(TeamPanel, { dict: getDict("en"), inviteToken: null }),
    );
    try {
      await flush();
      const createInvite = buttonByText(container, getDict("en").teamInviteCreate);
      await act(async () => createInvite!.click());
      await flush();
      expect(container.textContent).toContain("invite=abc");
      // Copy with no clipboard available must not claim success.
      const copy = buttonByText(container, getDict("en").teamCopy);
      expect(copy).toBeTruthy();
      await act(async () => copy!.click());
      await flush();
      expect(container.textContent).not.toContain(getDict("en").teamCopied);
      // Switching teams drops the other team's link.
      const two = [...container.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Team Two"),
      );
      const email = container.querySelector<HTMLInputElement>('input[type="email"]')!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype, "value",
        )!.set!;
        setter.call(email, "person@example.com");
        email.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
      await act(async () => two!.click());
      await flush();
      expect(container.textContent).not.toContain("invite=abc");
      expect(
        container.querySelector<HTMLInputElement>('input[type="email"]')!.value,
      ).toBe("");
      // A 200 without invitePath is an honest error, never a fake link.
      const create2 = buttonByText(container, getDict("en").teamInviteCreate);
      await act(async () => create2!.click());
      await flush();
      expect(container.textContent).not.toContain("undefined");
      expect(container.textContent).toContain(getDict("en").teamError);
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});

describe("structural pins — sibling sweep", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("both surfaces guard overlapping loads with a sequence, and validate payload shapes before rendering them", () => {
    const settings = read("src/components/SettingsForm.tsx");
    const team = read("src/app/team/TeamPanel.tsx");
    expect(settings).toMatch(/loadSeq/);
    expect(team).toMatch(/detailSeq/);
    expect(settings).not.toMatch(/holdRequests\) \? qd\.holdRequests\.length : 0/);
    expect(team).not.toMatch(/window\.location\.origin\}\$\{d\.invitePath\}/);
  });
  it("EN/AR copy reused stays language-pure", () => {
    expect(getDict("en").teamError).not.toMatch(/[؀-ۿ]/);
    expect(getDict("ar").teamError).toMatch(/[؀-ۿ]/);
    expect(getDict("ar").dialTitle).toMatch(/[؀-ۿ]/);
  });
});

describe("pure load-shape helpers", () => {
  it("team parsers reject wrong shapes and selection never points at a vanished team", async () => {
    const team = await import("@/app/team/team-load");
    expect(team.parseWorkspacesPayload({ workspaces: [], myEvents: [] })).toEqual({
      workspaces: [], myEvents: [],
    });
    expect(team.parseWorkspacesPayload({ workspaces: [{ id: "w1" }], myEvents: [] })).toBeNull();
    expect(team.parseDetailPayload({ members: [], events: [{ id: "e1" }] })).toBeNull();
    const ws = [
      { id: "w1", name: "One", role: "owner" as const },
      { id: "w2", name: "Two", role: "member" as const },
    ];
    expect(team.nextSelected("w2", ws)).toBe("w2");
    expect(team.nextSelected("gone", ws)).toBe("w1");
    expect(team.nextSelected("gone", [])).toBeNull();
    expect(team.inviteLinkFrom("https://x.test", { invitePath: "/team?i=1" }))
      .toBe("https://x.test/team?i=1");
    expect(team.inviteLinkFrom("https://x.test", {})).toBeNull();
    expect(team.inviteLinkFrom("https://x.test", { invitePath: "https://evil.test" })).toBeNull();
  });
  it("settings shape + pending count never invent a zero", async () => {
    const settings = await import("@/components/settings/settings-load");
    expect(settings.settingsEventShapeOk(baseEvent)).toBe(true);
    expect(settings.settingsEventShapeOk({ ...baseEvent, mealOptions: [1] })).toBe(false);
    expect(settings.pendingRequestCount({ holdRequests: [1, 2] })).toBe(2);
    expect(settings.pendingRequestCount({})).toBeNull();
    expect(settings.pendingRequestCount(null)).toBeNull();
  });
});
