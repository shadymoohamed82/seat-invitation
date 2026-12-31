/**
 * Field-error primitive (Lane E S1-2, GOV.UK pattern studied):
 * the error lives at the field, wired with aria-invalid +
 * aria-describedby, values preserved by the caller, and a
 * focused summary links to each field on submit. Copy is the
 * caller's dictionary string — an instruction ("Enter the
 * guest's name"), never a bare "invalid". Whole-operation
 * failures keep ErrorNotice; this is for field-level truth.
 */
"use client";
import { useEffect, useRef } from "react";

/** Spread onto the input: ` {...fieldErrorProps("guest-name", err)}` */
export function fieldErrorProps(fieldId: string, error?: string) {
  return error
    ? { "aria-invalid": true as const, "aria-describedby": `${fieldId}-error` }
    : {};
}

export function FieldError({ fieldId, error }: { fieldId: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={`${fieldId}-error`} className="field-error">
      <span aria-hidden="true" className="field-error-mark">!</span>
      {error}
    </p>
  );
}

/** Focused on mount (submit with errors); each line jumps to its field. */
export function ErrorSummary({
  title,
  errors,
}: {
  title: string;
  errors: { fieldId: string; message: string }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Refocus when the error SET changes (a second submit with the
  // same count but different fields must still land here), keyed
  // by content so an inline array identity cannot steal focus on
  // every render.
  const signature = errors.map((e) => `${e.fieldId}:${e.message}`).join("|");
  useEffect(() => {
    if (signature) ref.current?.focus();
  }, [signature]);
  if (!errors.length) return null;
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="state-notice state-notice-error">
      <span aria-hidden="true" className="state-notice-mark">!</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <ul className="mt-1 space-y-1 text-sm">
          {errors.map((e) => (
            <li key={e.fieldId}>
              <a className="field-error-link" href={`#${e.fieldId}`}>{e.message}</a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Disabled-button reason (Lane E S2-9): a button that cannot be
 * used says why, adjacent, in-language — never tooltip-only,
 * never opacity alone. Prefer enabled+explain for validation;
 * disabled is for in-flight/impossible, with this beside it.
 */
export function DisabledReason({ id, reason }: { id?: string; reason?: string }) {
  if (!reason) return null;
  return <p id={id} className="meta-text">{reason}</p>;
}
