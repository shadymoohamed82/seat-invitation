"use client";

/**
 * The rename/delete two-tap controls — extracted verbatim from
 * TemplateRow.tsx (step 2, feature boundaries, 2b).
 *
 * No behaviour change: the component, its props and its copy are
 * byte-identical to the inline version; only the home moved, so the
 * row file stays under the clean-code file cap and the actions are
 * importable without the row content.
 */
import { useState, type CSSProperties } from "react";
import { translateKnownMessage } from "@/lib/i18n-client";
import type { TemplateSummary } from "@/lib/shared/template-types";
import type { Dict } from "@/lib/i18n-client";

/**
 * The rename/delete two-tap controls, shared by the dashboard list
 * and /home (the picker does not manage — it previews and applies).
 * The parent owns the API call: onRename / onDelete throw on
 * failure (the error is shown here, in the current language) and
 * the parent reloads its list through onChanged on success.
 * Renaming to a name the library already has warns (E P7) but never
 * blocks — the host may keep two same-named templates if they want.
 */
export function TemplateManageActions({
  t,
  dict,
  onRename,
  onDelete,
  onChanged,
  isDuplicateName,
  buttonStyles,
}: {
  t: TemplateSummary;
  dict: Dict;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
  /** The parent reloads its list after a successful rename/delete. */
  onChanged: () => void;
  /** Optional duplicate-name checker, bound to the parent's list. */
  isDuplicateName?: (name: string) => boolean;
  /**
   * Optional button styling for a themed surface (the dashboard
   * passes its venue theme). Without it the buttons use the shared
   * gold/danger treatment (btn-gold + the Grand Hall burgundy).
   */
  buttonStyles?: {
    primary?: CSSProperties;
    danger?: CSSProperties;
    outline?: CSSProperties;
  };
}) {
  const [renaming, setRenaming] = useState(false);
  const [renameName, setRenameName] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const duplicateWarn =
    renaming && isDuplicateName && renameName.trim() !== t.name.trim() && isDuplicateName(renameName.trim());

  async function run(action: () => Promise<void>, done: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      done();
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? translateKnownMessage(err.message, dict) : dict.error,
      );
    } finally {
      setBusy(false);
    }
  }

  const primaryStyle = buttonStyles?.primary;
  const dangerStyle = buttonStyles?.danger ?? { background: "#6D1A2D", color: "#FFF6E8" };
  const outlineStyle = buttonStyles?.outline;
  const outlineClass = "rounded-full border px-4 py-2 text-sm font-bold";
  const primaryClass = primaryStyle
    ? "rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
    : "btn-gold rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50";

  if (renaming) {
    return (
      <div className="mt-2">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            maxLength={120}
            aria-label={dict.templateNameLabel}
            className="min-w-0 flex-1 rounded-full border px-4 py-2 text-sm"
            style={outlineStyle}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                run(() => onRename(renameName.trim()), () => setRenaming(false))
              }
              disabled={!renameName.trim() || busy}
              className={primaryClass}
              style={primaryStyle}
            >
              {busy ? dict.pendingSavingName : dict.templatesSaveName}
            </button>
            <button
              type="button"
              onClick={() => setRenaming(false)}
              className={outlineClass}
              style={outlineStyle}
            >
              {dict.templatesCancel}
            </button>
          </div>
        </div>
        {duplicateWarn && (
          <p className="mt-2 text-sm font-semibold">
            {dict.templatesDuplicateNameWarn.replace("{name}", renameName.trim())}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold">
            {error}
          </p>
        )}
      </div>
    );
  }

  if (confirmingDelete) {
    return (
      <div className="mt-2">
        <p className="text-sm font-semibold">{dict.templatesDeleteConfirm}</p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => run(onDelete, () => setConfirmingDelete(false))}
            disabled={busy}
            className="rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={dangerStyle}
          >
            {busy ? dict.pendingDeletingTemplate : dict.templatesDeleteYes}
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDelete(false)}
            className={outlineClass}
            style={outlineStyle}
          >
            {dict.templatesCancel}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          setRenaming(true);
          setRenameName(t.name);
          setConfirmingDelete(false);
          setError(null);
        }}
        className={outlineClass}
        style={outlineStyle}
      >
        {dict.templatesRename}
      </button>
      <button
        type="button"
        onClick={() => {
          setConfirmingDelete(true);
          setRenaming(false);
          setError(null);
        }}
        className={outlineClass}
        style={outlineStyle}
      >
        {dict.templatesDelete}
      </button>
      {error && (
        <p role="alert" className="mt-2 w-full text-sm font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}
