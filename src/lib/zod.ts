/**
 * The repo's single zod entry point — every file that validates with zod
 * imports `z` from here (`@/lib/zod`), never from `"zod"` directly.
 *
 * Why one entry point: zod 4 changed the DEFAULT error wording
 * (B1 in the migration report: "String must contain at least 1
 * character(s)" became "Too small: expected string to have >=1
 * characters", "Required" became "Invalid input: expected …, received
 * undefined", …). Those defaults reach users through `parseBody`
 * (`src/lib/api.ts`, the only place default messages surface), so the
 * migration pins the v3 wording globally with `z.config({ customError })`
 * instead of rewriting ~102 call sites. `customError` is only consulted
 * for issues WITHOUT a custom message — every product-authored message
 * (refines, `.min(1, "…")`, `.regex(…, "…")`, …) passes through
 * untouched, verified by `tests/zod-v3-error-messages.test.ts`.
 *
 * The pin reproduces zod v3's `defaultErrorMap` exactly for every issue
 * shape the repo can produce (captured from zod 3.25.76 before the
 * upgrade; see the test). Codes v3 renamed (`invalid_string` →
 * `invalid_format`, `invalid_enum_value` → `invalid_value`) are mapped
 * back to the v3 wording from the v4 issue fields. Anything this mapper
 * does not recognise returns `undefined` and keeps zod 4's default.
 *
 * Known accepted delta (B3, cannot be pinned back): when an array is
 * BOTH over-long AND has bad items, zod 4 reports only the length
 * issue, where v3 reported the length issue plus one per bad item.
 * The first message and the accept/reject verdict are unchanged.
 *
 * Do NOT import `z` from `"zod"` anywhere else in `src/` or `tests/` —
 * the dual-instance rule: v3 and v4 `z` are different instances and the
 * tree must end fully on v4 (`@/lib/zod` is the only file that imports
 * `"zod"`). `tests/vitest.setup.ts` imports this module so the pin is
 * active in every test worker too.
 */
import { z } from "zod";

/** Loose view of a zod v4 issue — only the fields the mapper reads. */
type LooseIssue = {
  code: string;
  [key: string]: unknown;
};

function asText(value: unknown): string {
  return String(value);
}

/**
 * zod v3's `getParsedType`, reproduced: the "received …" word in
 * `Expected X, received Y`. Order matters (array before null, NaN
 * before number, promise/map/set/date before plain object).
 */
function v3ReceivedType(input: unknown): string {
  if (typeof input === "undefined") return "undefined";
  if (typeof input === "string") return "string";
  if (typeof input === "number") return Number.isNaN(input) ? "nan" : "number";
  if (typeof input === "boolean") return "boolean";
  if (typeof input === "function") return "function";
  if (typeof input === "bigint") return "bigint";
  if (typeof input === "symbol") return "symbol";
  if (typeof input === "object") {
    if (input === null) return "null";
    if (Array.isArray(input)) return "array";
    const thenable = input as { then?: unknown; catch?: unknown };
    if (typeof thenable.then === "function" && typeof thenable.catch === "function") {
      return "promise";
    }
    if (input instanceof Map) return "map";
    if (input instanceof Set) return "set";
    if (input instanceof Date) return "date";
    return "object";
  }
  return "unknown";
}

/**
 * zod v3's `defaultErrorMap`, re-implemented over zod v4 issues.
 * Returns `undefined` for anything unmapped (keeps the v4 default).
 */
function v3ErrorMessage(issue: LooseIssue): string | undefined {
  const input = issue.input;

  switch (issue.code) {
    case "invalid_type": {
      // v3 reported a missing value as "Required", not as a type error.
      if (input === undefined) return "Required";
      const expected = issue.expected === "int" ? "integer" : asText(issue.expected);
      let received = v3ReceivedType(input);
      // v3's int check reported a non-integer number as "float".
      if (issue.expected === "int" && typeof input === "number" && !Number.isInteger(input)) {
        received = "float";
      }
      return `Expected ${expected}, received ${received}`;
    }

    case "too_small":
    case "too_big": {
      const small = issue.code === "too_small";
      const bound = small ? issue.minimum : issue.maximum;
      const inclusive = issue.inclusive !== false;
      const exact = issue.exact === true;
      const origin = asText(issue.origin ?? issue.type ?? "");
      if (origin === "string") {
        const word = exact
          ? "exactly"
          : small
            ? inclusive
              ? "at least"
              : "more than"
            : inclusive
              ? "at most"
              : "less than";
        return `String must contain ${word} ${asText(bound)} character(s)`;
      }
      if (origin === "number" || origin === "bigint") {
        const word = exact
          ? "exactly"
          : small
            ? inclusive
              ? "greater than or equal to"
              : "greater than"
            : inclusive
              ? "less than or equal to"
              : "less than";
        return `Number must be ${word} ${asText(bound)}`;
      }
      if (origin === "array") {
        const word = exact
          ? "exactly"
          : small
            ? inclusive
              ? "at least"
              : "more than"
            : inclusive
              ? "at most"
              : "less than";
        return `Array must contain ${word} ${asText(bound)} element(s)`;
      }
      if (origin === "date") {
        const word = exact
          ? "exactly"
          : small
            ? inclusive
              ? "greater than or equal to"
              : "greater than"
            : inclusive
              ? "less than or equal to"
              : "less than";
        return `Date must be ${word} ${new Date(Number(bound))}`;
      }
      // v3 had no wording for any other origin — it said "Invalid input".
      return "Invalid input";
    }

    case "invalid_format": {
      const format = asText(issue.format ?? "");
      switch (format) {
        case "regex":
          return "Invalid";
        case "starts_with":
          return `Invalid input: must start with "${asText(issue.prefix)}"`;
        case "ends_with":
          return `Invalid input: must end with "${asText(issue.suffix)}"`;
        case "includes":
          return `Invalid input: must include "${asText(issue.includes)}"`;
        default:
          // v3: "Invalid email" / "Invalid url" / "Invalid uuid" / …
          return `Invalid ${format}`;
      }
    }

    case "invalid_value": {
      const values = (Array.isArray(issue.values) ? issue.values : []) as unknown[];
      // A literal failure is a v4 invalid_value too; v3 worded it
      // differently ("Invalid literal value, expected …"). The schema
      // kind is visible on the issue's instance; anything else is an enum.
      const inst = issue.inst as { def?: { type?: string } } | undefined;
      if (inst?.def?.type === "literal") {
        return `Invalid literal value, expected ${JSON.stringify(values[0])}`;
      }
      const expected = values.map((v) => `'${asText(v)}'`).join(" | ");
      return `Invalid enum value. Expected ${expected}, received '${asText(input)}'`;
    }

    case "unrecognized_keys": {
      const keys = (Array.isArray(issue.keys) ? issue.keys : []) as unknown[];
      return `Unrecognized key(s) in object: ${keys.map((k) => `'${asText(k)}'`).join(", ")}`;
    }

    case "invalid_union":
      // v3 and v4 agree here; stated explicitly so the pin is total.
      return "Invalid input";

    case "not_multiple_of":
      return `Number must be a multiple of ${asText(issue.divisor)}`;

    case "not_finite":
      return "Number must be finite";

    case "custom":
      // Reached only when no custom message was set (a message, when
      // present, bypasses customError entirely). v3's default was
      // "Invalid input", and v4's is too — stated explicitly.
      return "Invalid input";

    default:
      return undefined;
  }
}

z.config({
  customError: (issue) => v3ErrorMessage(issue as unknown as LooseIssue),
});

export { z };
