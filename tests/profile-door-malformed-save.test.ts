/**
 * R1 silent-failure lane B — ProfileEditor false save +
 * DoorCredentialPanel malformed revoke/PIN responses.
 *
 * Defects pinned here:
 *  - ProfileEditor: any res.ok — even a malformed 200 with no
 *    {profile} — showed "Profile saved.", moved the dirty
 *    baseline (guard cleared) and refreshed. The edit looked
 *    saved when nothing proved it.
 *  - DoorCredentialPanel revoke: any res.ok cleared the door
 *    link locally; a malformed 200 ({}, {revoked:"yes"},
 *    unparseable) told the organizer door access had ended
 *    while it may still live.
 *  - DoorCredentialPanel PIN: any res.ok showed "Saved." and
 *    cleared the typed PIN; a malformed 200, or one whose
 *    event.doorPinSet contradicts the requested set/clear,
 *    proved nothing.
 *  - Create accepted a truthy non-string doorLink.
 *  - A same-tick double dispatch (stale busy closure) fired
 *    two mutations; the older answer could land last.
 *
 * Pattern: success only after the real success shape
 * (PUT {profile:{accountId}} / DELETE {revoked:boolean} /
 * PATCH {event:{doorPinSet matches request}}); malformed =
 * named failure in place, input/link/dirty retained, same
 * button retries. Existing dict keys only (EN/AR parity kept).
 * jsdom + mocked fetch/hostFetch, as in
 * tests/silent-failure-r1-sweep.test.ts.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import React, { act } from "react";
import type { Root } from "react-dom/client";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: () => {} }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));
vi.mock("@/lib/host-client", () => ({
  hostFetch: vi.fn(),
  getHostSecret: () => null,
  withHost: (p: string) => p,
  csrfHeaders: () => ({}),
}));

import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import { hostFetch } from "@/lib/host-client";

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
  url: "http://localhost:3107/home/profile",
});
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    (globalThis as Record<string, unknown>)[key] =
      dom.window[key as keyof typeof dom.window];
  }
}
const { createRoot } = await import("react-dom/client");
const ProfileEditor = (await import("@/app/home/profile/ProfileEditor")).default;
const DoorCredentialPanel = (await import("@/components/dashboard/DoorCredentialPanel")).default;

const en = getDict("en");
const ar = getDict("ar");
const fetchMock = vi.fn();
const hostFetchMock = vi.mocked(hostFetch);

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
const buttonByText = (c: HTMLElement, text: string) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
function setValue(input: HTMLInputElement, value: string) {
  const win = dom.window as unknown as Window & typeof globalThis;
  const setter = Object.getOwnPropertyDescriptor(
    win.HTMLInputElement.prototype, "value",
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
    input.dispatchEvent(new win.Event("change", { bubbles: true }));
  });
}
const okJson = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => data });
const okUnparseable = () =>
  Promise.resolve({
    ok: true, status: 200,
    json: async () => { throw new Error("not json"); },
  });

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

describe("ProfileEditor malformed save response", () => {
  async function editedEditor(lang: "en" | "ar" = "en") {
    const view = render(
      React.createElement(ProfileEditor, { initial: null, venues: [] }), lang,
    );
    const nameInput = view.container.querySelector<HTMLInputElement>("input");
    if (!nameInput) throw new Error("no name input");
    setValue(nameInput, "Shady Events");
    await flush();
    return { ...view, nameInput };
  }

  it("200 {} is a named failure: no saved claim, dirty + input retained, no refresh", async () => {
    fetchMock.mockReturnValue(okJson({}));
    const { container, nameInput, cleanup } = await editedEditor();
    const save = buttonByText(container, en.profileSave);
    act(() => save?.click());
    await flush();
    expect(container.textContent).toContain(en.errorTitle);
    expect(container.textContent).not.toContain(en.profileSaved);
    expect(container.textContent).toContain(en.profileUnsavedChanges);
    expect(nameInput.value).toBe("Shady Events");
    expect(refreshMock).not.toHaveBeenCalled();
    cleanup();
  });

  it("200 {profile:null} and unparseable 200 are failures too, retry then succeeds", async () => {
    fetchMock
      .mockReturnValueOnce(okJson({ profile: null }))
      .mockReturnValueOnce(okUnparseable())
      .mockReturnValueOnce(okJson({ profile: { accountId: "acc-1" } }));
    const { container, cleanup } = await editedEditor();
    for (let i = 0; i < 2; i++) {
      act(() => buttonByText(container, en.profileSave)?.click());
      await flush();
      expect(container.textContent).toContain(en.errorTitle);
      expect(container.textContent).not.toContain(en.profileSaved);
      expect(container.textContent).toContain(en.profileUnsavedChanges);
    }
    act(() => buttonByText(container, en.profileSave)?.click());
    await flush();
    expect(container.textContent).toContain(en.profileSaved);
    expect(container.textContent).not.toContain(en.profileUnsavedChanges);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("Arabic malformed save names the failure in Arabic only", async () => {
    fetchMock.mockReturnValue(okJson({ ok: true }));
    const { container, cleanup } = await editedEditor("ar");
    act(() => buttonByText(container, ar.profileSave)?.click());
    await flush();
    expect(container.textContent).toContain(ar.errorTitle);
    expect(container.textContent).not.toContain(ar.profileSaved);
    expect(container.textContent).not.toContain(en.errorTitle);
    expect(container.textContent).toContain(ar.profileUnsavedChanges);
    cleanup();
  });

  it("same-tick double save dispatches one PUT", async () => {
    let resolveFetch: (v: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((r) => { resolveFetch = r; }));
    const { container, cleanup } = await editedEditor();
    const save = buttonByText(container, en.profileSave);
    act(() => { save?.click(); save?.click(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFetch({ ok: true, status: 200, json: async () => ({ profile: { accountId: "acc-1" } }) });
    });
    await flush();
    expect(container.textContent).toContain(en.profileSaved);
    cleanup();
  });
});

describe("DoorCredentialPanel malformed revoke/PIN responses", () => {
  const LINK = "https://example.test/door#credential";
  async function panelWithLink() {
    hostFetchMock.mockReturnValueOnce(okJson({ doorLink: LINK }) as never);
    const view = render(React.createElement(DoorCredentialPanel, { eventId: "ev-1" }));
    act(() => buttonByText(view.container, "Create door link")?.click());
    await flush();
    expect(view.container.textContent).toContain(LINK);
    return view;
  }

  it("revoke 200 {} keeps the link and names the failure; retry with {revoked:true} clears", async () => {
    const { container, cleanup } = await panelWithLink();
    hostFetchMock.mockReturnValueOnce(okJson({}) as never);
    act(() => buttonByText(container, "Revoke")?.click());
    await flush();
    expect(container.textContent).toContain(LINK);
    expect(container.textContent).toContain(en.errorTitle);
    hostFetchMock.mockReturnValueOnce(okJson({ revoked: true }) as never);
    act(() => buttonByText(container, "Revoke")?.click());
    await flush();
    expect(container.textContent).not.toContain(LINK);
    cleanup();
  });

  it("revoke 200 {revoked:'yes'} / unparseable keep the link", async () => {
    const { container, cleanup } = await panelWithLink();
    for (const reply of [okJson({ revoked: "yes" }), okUnparseable()]) {
      hostFetchMock.mockReturnValueOnce(reply as never);
      act(() => buttonByText(container, "Revoke")?.click());
      await flush();
      expect(container.textContent).toContain(LINK);
      expect(container.textContent).toContain(en.errorTitle);
    }
    cleanup();
  });

  it("PIN save 200 {} / doorPinSet mismatch: no Saved, PIN retained; matching shape saves", async () => {
    const view = render(React.createElement(DoorCredentialPanel, { eventId: "ev-1" }));
    const { container, cleanup } = view;
    const pinInput = container.querySelector<HTMLInputElement>("#night-pin input");
    if (!pinInput) throw new Error("no PIN input");
    setValue(pinInput, "1234");
    for (const reply of [okJson({}), okJson({ event: { doorPinSet: false } }), okUnparseable()]) {
      hostFetchMock.mockReturnValueOnce(reply as never);
      act(() => buttonByText(container, "Save PIN")?.click());
      await flush();
      expect(container.textContent).not.toContain("Saved.");
      expect(container.textContent).toContain(en.errorTitle);
      expect(pinInput.value).toBe("1234");
    }
    hostFetchMock.mockReturnValueOnce(okJson({ event: { doorPinSet: true } }) as never);
    act(() => buttonByText(container, "Save PIN")?.click());
    await flush();
    expect(container.textContent).toContain("Saved.");
    expect(pinInput.value).toBe("");
    cleanup();
  });

  it("PIN clear contradicted by doorPinSet:true is a failure, not Saved", async () => {
    const { container, cleanup } = render(
      React.createElement(DoorCredentialPanel, { eventId: "ev-1", pinSet: true }),
    );
    hostFetchMock.mockReturnValueOnce(okJson({ event: { doorPinSet: true } }) as never);
    act(() => buttonByText(container, "Remove PIN")?.click());
    await flush();
    expect(container.textContent).not.toContain("Saved.");
    expect(container.textContent).toContain(en.errorTitle);
    hostFetchMock.mockReturnValueOnce(okJson({ event: { doorPinSet: false } }) as never);
    act(() => buttonByText(container, "Remove PIN")?.click());
    await flush();
    expect(container.textContent).toContain("Saved.");
    cleanup();
  });

  it("create 200 with a non-string doorLink is a failure, nothing shown as a link", async () => {
    const { container, cleanup } = render(
      React.createElement(DoorCredentialPanel, { eventId: "ev-1" }),
    );
    hostFetchMock.mockReturnValueOnce(okJson({ doorLink: 12345 }) as never);
    act(() => buttonByText(container, "Create door link")?.click());
    await flush();
    expect(container.textContent).toContain(en.errorTitle);
    expect(container.textContent).not.toContain("12345");
    expect(buttonByText(container, "Revoke")).toBeUndefined();
    cleanup();
  });

  it("same-tick double create dispatches one POST (no orphaned rotation)", async () => {
    let resolveFetch: (v: unknown) => void = () => {};
    hostFetchMock.mockReturnValue(new Promise((r) => { resolveFetch = r; }) as never);
    const { container, cleanup } = render(
      React.createElement(DoorCredentialPanel, { eventId: "ev-1" }),
    );
    const create = buttonByText(container, "Create door link");
    act(() => { create?.click(); create?.click(); });
    expect(hostFetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFetch({ ok: true, status: 201, json: async () => ({ doorLink: LINK }) });
    });
    await flush();
    expect(container.textContent).toContain(LINK);
    cleanup();
  });
});
