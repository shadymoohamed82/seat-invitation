/**
 * Outcome of "approve selected" in the approval queue.
 *
 * A request the server refused, or that never reached the server,
 * is a FAILURE the organizer must see and can retry — it is never
 * a decline. Only a confirmed ok counts as approved; every other
 * id comes back in failedIds so the queue keeps it selected.
 * One row throwing (offline mid-batch) never aborts the rest.
 */
export interface ApproveSelectedOutcome {
  approved: number;
  failedIds: string[];
}

export async function approveSelectedRequests(
  ids: Iterable<string>,
  send: (id: string) => Promise<boolean>,
): Promise<ApproveSelectedOutcome> {
  let approved = 0;
  const failedIds: string[] = [];
  for (const id of ids) {
    try {
      if (await send(id)) approved++;
      else failedIds.push(id);
    } catch {
      failedIds.push(id);
    }
  }
  return { approved, failedIds };
}
