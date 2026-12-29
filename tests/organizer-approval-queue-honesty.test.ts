/**
 * Organizer journey cohesion: the RSVP/seat approval queue must
 * never lie about a save. A failed approve is NOT a decline, a
 * failed decide/bulk is not silence, and a failed first load is
 * not "no requests waiting".
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { approveSelectedRequests } from "@/components/dashboard/approval-queue-outcome";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("approve-selected outcome honesty", () => {
  it("counts only real approvals; failures stay retryable, never 'declined'", async () => {
    const outcome = await approveSelectedRequests(
      ["a", "b", "c"],
      async (id) => id !== "b",
    );
    expect(outcome.approved).toBe(2);
    expect(outcome.failedIds).toEqual(["b"]);
  });

  it("a network throw on one row does not abort or misreport the rest", async () => {
    const outcome = await approveSelectedRequests(["a", "b", "c"], async (id) => {
      if (id === "a") throw new Error("offline");
      return true;
    });
    expect(outcome.approved).toBe(2);
    expect(outcome.failedIds).toEqual(["a"]);
  });
});

describe("approval queue surfaces failure in the organizer's language", () => {
  const queue = read("src/components/dashboard/ApprovalQueue.tsx");

  it("decide and bulk set an error on non-ok and on throw", () => {
    // Lane C: the failure is named specifically (queue retained),
    // not the generic dict.error.
    expect(queue).toContain("setActionError(dict.queueActionFailed)");
    // Design29: one shared StateNotice owns the alert role.
    expect(queue).toContain('<StateNotice tone="danger"');
    expect(read("src/components/shared/room-state.tsx")).toContain('role={tone === "danger" ? "alert" : "status"}');
    // The old silent shapes are gone.
    expect(queue).not.toContain("else declined++");
  });

  it("failed selected rows stay selected for retry", () => {
    expect(queue).toContain("setSelected(new Set(outcome.failedIds))");
  });

  it("result and error render even when the queue just emptied", () => {
    const titleAt = queue.indexOf("dict.queueTitle");
    const emptyAt = queue.indexOf("requests.length === 0");
    const resultAt = queue.indexOf("{result &&");
    const alertAt = queue.indexOf('<StateNotice tone="danger"');
    expect(titleAt).toBeGreaterThan(-1);
    expect(resultAt).toBeGreaterThan(titleAt);
    expect(resultAt).toBeLessThan(emptyAt);
    expect(alertAt).toBeGreaterThan(titleAt);
    expect(alertAt).toBeLessThan(emptyAt);
  });

  it("a failed load does not claim the queue is empty", () => {
    expect(queue).toContain("loadFailed");
    expect(queue).toContain("setLoadFailed(true)");
    expect(queue).toContain("setLoadFailed(false)");
  });
});
