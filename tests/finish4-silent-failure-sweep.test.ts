/**
 * FINISHING lane 4 — remaining silent-failure sweep.
 * A malformed 200 must never read as success/empty, raw server
 * English must never reach the AR UI, and drafts/selections are
 * preserved for an in-place retry. Behavioural for pure helpers
 * and the settings-actions factory; source pins for component
 * wiring (precedent: silent-failure-false-success.test.ts).
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hostFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/host-client", () => ({
  hostFetch: hostFetchMock,
  csrfHeaders: () => ({ "x-csrf-token": "test" }),
}));

import { ownedEvents } from "@/app/agent/approvals/agent-panel-view";
import { fetchSeatingRules } from "@/components/dashboard/seating-rules-helpers";
import { createSettingsActions } from "@/components/settings/settings-actions";
import { applyInviteActionPayload } from "@/components/invite/invite-load";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const okJson = (body: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: async () => body });

beforeEach(() => hostFetchMock.mockReset());

describe("malformed 200 is not empty/success (behavioural)", () => {
  it("ownedEvents: malformed payload is null, real empty is []", () => {
    expect(ownedEvents({})).toBeNull();
    expect(ownedEvents(null)).toBeNull();
    expect(ownedEvents({ events: "x" })).toBeNull();
    expect(ownedEvents({ events: [] })).toEqual([]);
    expect(ownedEvents({ events: [{ id: "e1", name: "A" }, { id: 3 }] }))
      .toEqual([{ id: "e1", name: "A" }]);
  });

  it("fetchSeatingRules: 200 without rules/warnings arrays throws", async () => {
    hostFetchMock.mockImplementation(() => okJson({}));
    await expect(fetchSeatingRules("e1")).rejects.toThrow();
    hostFetchMock.mockImplementation(() => okJson({ rules: [], warnings: [] }));
    await expect(fetchSeatingRules("e1")).resolves.toEqual({ rules: [], warnings: [] });
  });

  it("invite action payload: malformed invite falls back to the GET", async () => {
    const applyPayload = vi.fn((n: never) => n);
    const loadData = vi.fn(async () => null);
    await applyInviteActionPayload(
      { applyPayload: applyPayload as never, loadData }, { guest: null });
    expect(applyPayload).not.toHaveBeenCalled();
    expect(loadData).toHaveBeenCalledOnce();
  });

  it("settings disposition: refused bulk keeps pending count + notice, never zeroes", async () => {
    const setPendingRequests = vi.fn();
    const setDisposition = vi.fn();
    const setNotice = vi.fn();
    const setSaved = vi.fn();
    hostFetchMock
      .mockImplementationOnce(() => okJson({ event: { id: "event-1" } }))
      .mockImplementation(() => Promise.resolve({
        ok: false, status: 500, json: async () => ({ error: "boom" }),
      }));
    const actions = createSettingsActions({
      eventId: "event-1", dict: getDict("ar"), lang: "ar",
      event: { id: "event-1", date: "2999-01-01T00:00:00.000Z", mealOptions: [] },
      meals: [], removedMealNames: [], mealCounts: {},
      name: "A", date: "", inviteText: "", questions: [], themeKey: "venue",
      original: { name: "A", meals: [], inviteText: "", questions: [], themeKey: "venue" },
      pickMode: "instant", originalPickMode: "approval",
      pendingRequests: 3, setPendingRequests,
      disposition: "decline-all", setDisposition, dispositionMessage: "",
      load: vi.fn(async () => {}), setNotice, setSaved,
      setSaving: vi.fn(), setDateChangedNote: vi.fn(), setDoorModeChanged: vi.fn(),
      setAiApproved: vi.fn(), setDeadlineAffected: vi.fn(), setRemovedMealNames: vi.fn(),
    } as never);
    await actions.save();
    expect(setPendingRequests).not.toHaveBeenCalledWith(0);
    expect(setDisposition).not.toHaveBeenCalledWith(null);
    const titles = setNotice.mock.calls.map((c) => c[0]?.title).filter(Boolean);
    expect(titles).toContain(getDict("ar").errorTitle);
  });

  it("settings save: malformed 200 (no event) is not 'saved'", async () => {
    const setSaved = vi.fn();
    const setNotice = vi.fn();
    hostFetchMock.mockImplementation(() => okJson({}));
    const actions = createSettingsActions({
      eventId: "event-1", dict: getDict("en"), lang: "en",
      event: { id: "event-1", date: "2999-01-01T00:00:00.000Z", mealOptions: [] },
      meals: [], removedMealNames: [], mealCounts: {},
      name: "A", date: "", inviteText: "", questions: [], themeKey: "venue",
      original: { name: "A", meals: [], inviteText: "", questions: [], themeKey: "venue" },
      pickMode: "instant", originalPickMode: "instant", pendingRequests: 0,
      load: vi.fn(async () => {}), setNotice, setSaved,
      setSaving: vi.fn(), setDateChangedNote: vi.fn(), setDoorModeChanged: vi.fn(),
      setAiApproved: vi.fn(), setDeadlineAffected: vi.fn(), setRemovedMealNames: vi.fn(),
      setPendingRequests: vi.fn(), setDisposition: vi.fn(), dispositionMessage: "",
    } as never);
    await actions.save();
    expect(setSaved).not.toHaveBeenCalledWith(true);
  });
});

describe("component wiring pins (shape guard before success claim)", () => {
  const pins: [string, string][] = [
    ["src/components/dashboard/HostAccessPanel.tsx", "translateKnownMessage(data.error, dict)"],
    ["src/components/dashboard/HostAccessPanel.tsx", "typeof data.deputySecret !== \"string\""],
    ["src/components/dashboard/HostAccessPanel.tsx", "typeof data.hostSecret !== \"string\""],
    ["src/components/dashboard/HostGate.tsx", "typeof data.hostLink !== \"string\""],
    ["src/app/home/ClientLabelEditor.tsx", "\"label\" in data"],
    ["src/components/GeneralLinkForm.tsx", "typeof data.token !== \"string\""],
    ["src/components/invite/GuestViewSample.tsx", "isRecord(d?.event)"],
    ["src/components/ResendLink.tsx", "data.requestReceived === true"],
    ["src/app/agent/approvals/ApprovalsPanel.tsx", "Array.isArray(data?.approvals)"],
    ["src/app/agent/AgentSurface.tsx", "isRecord(data?.proposal)"],
    ["src/app/agent/approvals/ProposePanel.tsx", "isRecord(data?.proposal)"],
    ["src/app/automation/automation-overview.ts", "isAutomationOverview(fresh)"],
    ["src/components/settings/IdentityOverridesSection.tsx", "\"overrides\" in data"],
    ["src/components/DeadlineDispositionForm.tsx", "isRecord(data?.event)"],
    ["src/components/settings/WalkinPolicyForm.tsx", "isRecord(data?.event)"],
    ["src/components/settings/SeparateHallsSection.tsx", "data?.assigned !== true"],
    ["src/components/settings/InvitationEditorShell.tsx", "isRecord(data?.film)"],
    ["src/components/settings/WeddingFilmSection.tsx", "isRecord(data?.film)"],
    ["src/components/settings/SettingsHallSection.tsx", "Array.isArray(data?.restored)"],
    ["src/components/dashboard/SeatingRulesPanel.tsx", "typeof data?.rule?.id !== \"string\""],
    ["src/components/dashboard/useDashboard.ts", "typeof version !== \"string\""],
    ["src/components/dashboard/useDashboard.ts", "Array.isArray(data?.suggestions)"],
    ["src/app/operator/OperatorClient.tsx", "typeof data.code !== \"string\""],
    ["src/app/operator/OperatorClient.tsx", "data.steppedUp === true"],
    ["src/app/operator/OperatorErasureSupport.tsx", "Array.isArray(q.queue)"],
    ["src/app/events/[id]/open/OpenEventClient.tsx", "typeof data.resetCode !== \"string\""],
    ["src/app/home/HomeSignInForm.tsx", "typeof data.resetCode !== \"string\""],
    ["src/app/home/HomeSignInForm.tsx", "data.reset !== true"],
    ["src/app/halls/new/HallBuilder.tsx", "translateKnownMessage"],
    ["src/app/halls/new/HallBuilder.tsx", "isRecord(data.hall)"],
    ["src/app/home/HomeTemplates.tsx", "translateKnownMessage(data.error, dict)"],
    ["src/app/home/profile/AccountDataPanel.tsx", "content-disposition"],
    ["src/app/home/profile/AccountDataPanel.tsx", "data?.cancelled !== true"],
    ["src/components/door/use-door-meta.ts", "isStillOutside(data)"],
    ["src/components/door/use-door-submit.ts", "typeof data.guestName !== \"string\""],
    ["src/components/door/use-door-guest-actions.ts", "typeof data.enteredAt !== \"string\""],
    ["src/components/door/use-door-guest-actions.ts", "\"admitted\", \"pending\", \"closed\""],
    ["src/components/invite/invite-load.ts", "isInvitePayload(next)"],
    ["src/components/invite/invite-actions.ts", "d.declined !== true"],
    ["src/components/InviteFlow.tsx", "typeof d?.waitlistAt !== \"string\""],
    ["src/lib/ai-panel-actions.ts", "typeof data.eventId !== \"string\""],
    ["src/features/ai-assistant/design-taste.tsx", "Array.isArray(data.directions)"],
    ["src/features/ai-assistant/composer.tsx", "Array.isArray(data.guests)"],
    ["src/features/ai-assistant/registration.tsx", "typeof data.visible !== \"boolean\""],
    ["src/components/DuplicateForm.tsx", "typeof data?.event?.id !== \"string\""],
    ["src/lib/checkin-queue.ts", "Array.isArray(data?.accepted)"],
    ["src/features/halls/halls.ts", "SELECT id, name, name_ar, city, photo_hash"],
  ];
  it.each(pins)("%s contains %s", (file, needle) => {
    expect(read(file)).toContain(needle);
  });

  it("no direct raw server error display remains in swept surfaces", () => {
    for (const f of [
      "src/components/dashboard/HostAccessPanel.tsx",
      "src/app/halls/new/HallBuilder.tsx",
      "src/app/home/HomeTemplates.tsx",
    ]) {
      expect(read(f)).not.toMatch(/setError\(typeof data\.error === \"string\" \? data\.error|throw new Error\(data\.error \?\?|return data\.error \?\?/);
    }
  });
});
