/**
 * SettingsForm load shapes (silent-load siblings sweep).
 *
 * A 200 whose event is missing the arrays the form maps over is a
 * failed load, not a crash mid-load with the busy flag stuck and a
 * partial form: the form validates before it touches state and
 * shows the load-failed retry instead. Likewise an approvals
 * payload without a holdRequests array is an unknown pending
 * count, never a false zero the pick-mode dial acts on. Pure, so
 * the shape rules are testable without a browser.
 */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

export function settingsEventShapeOk(event: unknown): boolean {
  return (
    isRecord(event) &&
    typeof event.name === "string" &&
    typeof event.date === "string" &&
    isStringArray(event.mealOptions) &&
    isStringArray(event.mealOptionsAr) &&
    isStringArray(event.customQuestions)
  );
}

/** Optional collections: absent is fine, present-but-wrong is not. */
export function optionalArrayOk(value: unknown): boolean {
  return value === undefined || value === null || Array.isArray(value);
}

/** Pending-request count, or null when the payload cannot say. */
export function pendingRequestCount(data: unknown): number | null {
  if (!isRecord(data) || !Array.isArray(data.holdRequests)) return null;
  return data.holdRequests.length;
}
