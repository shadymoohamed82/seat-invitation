// @vitest-environment jsdom
/**
 * Next-batch lane C (R1 residuals) — ApprovalQueue decide/bulk
 * honesty. Design44 made a malformed load a named failure; the
 * write paths still trusted `res.ok` alone:
 *  - decide: a malformed 200 ({}, wrong id, status still pending,
 *    denied-when-approving) read as success — decline reason and
 *    selection were cleared with no failure named.
 *  - bulk: `data.approved ?? 0` dressed a malformed 200 up as
 *    "Approved 0 · declined 0." and cleared the selection.
 *  - approve-selected: a malformed 200 counted as approved.
 * Success now requires the real API shape; any failure is named
 * in place (EN/AR queueActionFailed), the queue/selection/typed
 * reason stay put, and the same button retries.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const hostFetch = vi.fn();
vi.mock("@/lib/host-client", () => ({
  hostFetch: (...args: unknown[]) => hostFetch(...args),
  withHost: (url: string) => url,
  csrfHeaders: () => ({}),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

import "@/lib/i18n";
import { getDict } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import ApprovalQueue from "@/components/dashboard/ApprovalQueue";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
const en = getDict("en");
const ar = getDict("ar");
const theme = { gold: "#c9a227", surface: "#fff" } as never;
// Read via index so the RED run names the missing key as a failed
// assertion instead of a compile error.
const enFail = (en as Record<string, string>).queueActionFailed;
const arFail = (ar as Record<string, string>).queueActionFailed;

const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const errJson = (status = 500) => ({ ok: false, status, json: async () => ({ error: "no" }) });
const request = (id: string, guestName: string) => ({
  id, guestName, partySize: 2,
  seatLabel: "Seat 3", tableLabel: "Table 1",
  createdAt: "2027-02-01T10:00:00.000Z",
  flags: { hard: false, soft: false, reasons: [] },
});
const decided = (id: string, status: "approved" | "denied") =>
  okJson({ request: { id, status } });

let container: HTMLDivElement;
let root: Root;

async function mount(lang: "en" | "ar", rows: unknown[]) {
  hostFetch.mockResolvedValueOnce(okJson({ holdRequests: rows }));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(LanguageProvider, {
      initialLang: lang, initialDict: getDict(lang),
      children: React.createElement(ApprovalQueue, {
        eventId: "e1", theme, refreshSignal: 0, active: true,
      } as never),
    } as never));
  });
  await act(async () => {});
  return container;
}

function button(label: string): HTMLButtonElement {
  const btn = [...container.querySelectorAll("button")]
    .find((b) => b.textContent?.trim() === label);
  expect(btn, `button "${label}"`).toBeTruthy();
  return btn as HTMLButtonElement;
}
async function click(label: string) {
  await act(async () => { button(label).click(); });
  await act(async () => {});
}
function checkbox(name: string): HTMLInputElement {
  const box = container.querySelector<HTMLInputElement>(
    `input[type="checkbox"][aria-label="${name}"]`,
  );
  expect(box, `checkbox "${name}"`).toBeTruthy();
  return box as HTMLInputElement;
}
async function toggle(name: string) {
  await act(async () => { checkbox(name).click(); });
  await act(async () => {});
}
const alertText = () =>
  container.querySelector('[role="alert"]')?.textContent ?? null;

beforeEach(() => { hostFetch.mockReset(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  container?.remove();
});

describe("decide success only on the real shape", () => {
  it("malformed 200 approve: named failure, row retained, retry succeeds", async () => {
    expect(enFail, "EN queueActionFailed key").toBeTruthy();
    await mount("en", [request("r1", "Sara Ahmed")]);
    hostFetch.mockResolvedValueOnce(okJson({}));
    await click(en.queueApprove);
    expect(alertText()).toContain(enFail);
    expect(container.textContent).toContain("Sara Ahmed");

    // Wrong-id / still-pending shapes are failures too.
    hostFetch.mockResolvedValueOnce(decided("someone-else", "approved"));
    await click(en.queueApprove);
    expect(alertText()).toContain(enFail);
    expect(container.textContent).toContain("Sara Ahmed");
    hostFetch.mockResolvedValueOnce(okJson({ request: { id: "r1", status: "pending" } }));
    await click(en.queueApprove);
    expect(alertText()).toContain(enFail);
    expect(container.textContent).toContain("Sara Ahmed");

    // Real shape: clears the failure, reloads, row leaves.
    hostFetch.mockResolvedValueOnce(decided("r1", "approved"));
    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [] }));
    await click(en.queueApprove);
    expect(alertText()).toBeNull();
    expect(container.textContent).not.toContain("Sara Ahmed");
  });

  it("malformed 200 decline keeps the typed reason for retry (AR)", async () => {
    expect(arFail, "AR queueActionFailed key").toBeTruthy();
    await mount("ar", [request("r1", "Sara Ahmed")]);
    await click(ar.queueDecline);
    const input = container.querySelector<HTMLInputElement>("input[maxlength]");
    expect(input).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype, "value",
      )?.set;
      setter?.call(input, "الطاولة محجوزة");
      input!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Approved-status body answering a decline is not a decline.
    hostFetch.mockResolvedValueOnce(decided("r1", "approved"));
    await click(ar.queueDecline);
    expect(alertText()).toContain(arFail);
    expect(container.textContent).toContain("Sara Ahmed");
    const kept = container.querySelector<HTMLInputElement>("input[maxlength]");
    expect(kept?.value).toBe("الطاولة محجوزة");

    hostFetch.mockResolvedValueOnce(decided("r1", "denied"));
    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [] }));
    await click(ar.queueDecline);
    expect(alertText()).toBeNull();
    expect(container.textContent).not.toContain("Sara Ahmed");
  });

  it("non-ok decide names the failure and keeps the row", async () => {
    await mount("en", [request("r1", "Sara Ahmed")]);
    hostFetch.mockResolvedValueOnce(errJson(409));
    await click(en.queueApprove);
    expect(alertText()).toContain(enFail);
    expect(container.textContent).toContain("Sara Ahmed");
  });
});

describe("bulk success only on the real shape", () => {
  it("malformed 200 bulk: no fake 0/0, queue + selection retained, retry reports real counts", async () => {
    await mount("en", [request("r1", "Sara Ahmed"), request("r2", "Omar Adel")]);
    await toggle("Sara Ahmed");
    const clean = en.queueApproveClean.replace("{count}", "2");

    hostFetch.mockResolvedValueOnce(okJson({}));
    await click(clean);
    expect(alertText()).toContain(enFail);
    expect(container.textContent).not.toContain(
      en.queueBulkDone.replace("{approved}", "0").replace("{declined}", "0"),
    );
    expect(container.textContent).toContain("Sara Ahmed");
    expect(checkbox("Sara Ahmed").checked).toBe(true);

    // String / negative counts are malformed, not numbers to print.
    hostFetch.mockResolvedValueOnce(
      okJson({ approved: "2", declined: 0, blocked: 0, leftPending: 0 }),
    );
    await click(clean);
    expect(alertText()).toContain(enFail);
    expect(checkbox("Sara Ahmed").checked).toBe(true);

    hostFetch.mockResolvedValueOnce(
      okJson({ approved: 2, declined: 0, blocked: 0, leftPending: 0 }),
    );
    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [] }));
    await click(clean);
    expect(alertText()).toBeNull();
    expect(container.textContent).toContain(
      en.queueBulkDone.replace("{approved}", "2").replace("{declined}", "0"),
    );
  });

  it("non-ok bulk names the failure and keeps the queue", async () => {
    await mount("en", [request("r1", "Sara Ahmed")]);
    hostFetch.mockResolvedValueOnce(errJson(500));
    await click(en.queueApproveClean.replace("{count}", "1"));
    expect(alertText()).toContain(enFail);
    expect(container.textContent).toContain("Sara Ahmed");
  });
});

describe("filter-empty honesty + queue a11y (adjacent, same file)", () => {
  it("a filter matching nothing does not claim the queue is empty", async () => {
    const enFilterEmpty = (en as Record<string, string>).queueFilterEmpty;
    const arFilterEmpty = (ar as Record<string, string>).queueFilterEmpty;
    expect(enFilterEmpty, "EN queueFilterEmpty key").toBeTruthy();
    expect(arFilterEmpty, "AR queueFilterEmpty key").toBeTruthy();
    await mount("en", [request("r1", "Sara Ahmed")]);
    await click(en.queueFilterBlocked);
    expect(container.textContent).toContain(enFilterEmpty);
    expect(container.textContent).not.toContain(en.queueEmpty);
    // The active filter is announced, not colour-only.
    expect(button(en.queueFilterBlocked).getAttribute("aria-pressed")).toBe("true");
    expect(button(en.queueFilterAll).getAttribute("aria-pressed")).toBe("false");
  });

  it("decline reason label is associated with its input", async () => {
    await mount("en", [request("r1", "Sara Ahmed")]);
    await click(en.queueDecline);
    const input = container.querySelector<HTMLInputElement>("input[maxlength]");
    expect(input?.id).toBeTruthy();
    const label = container.querySelector(`label[for="${input!.id}"]`);
    expect(label?.textContent).toContain(en.queueDeclineReason);
  });
});

describe("approve-selected success only on the real shape", () => {
  it("malformed 200 counts as failed: stays selected, no success line, retry approves", async () => {
    await mount("en", [request("r1", "Sara Ahmed")]);
    await toggle("Sara Ahmed");
    const selected = en.queueApproveSelected.replace("{count}", "1");

    hostFetch.mockResolvedValueOnce(okJson({}));
    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [request("r1", "Sara Ahmed")] }));
    await click(selected);
    expect(alertText()).toContain(enFail);
    expect(container.textContent).not.toContain(
      en.queueBulkDone.replace("{approved}", "1").replace("{declined}", "0"),
    );
    expect(checkbox("Sara Ahmed").checked).toBe(true);

    hostFetch.mockResolvedValueOnce(decided("r1", "approved"));
    hostFetch.mockResolvedValueOnce(okJson({ holdRequests: [] }));
    await click(selected);
    expect(alertText()).toBeNull();
    expect(container.textContent).toContain(
      en.queueBulkDone.replace("{approved}", "1").replace("{declined}", "0"),
    );
  });
});
