/**
 * Assistant panel — draft card (proposal §4.6, UX-NOTES §5).
 *
 * Paper-white card on the black panel, both themes. Order, always:
 * event name (serif, centred) → script placeholder → serif body →
 * character count. Buttons in order: Edit → tone dial → Shorter /
 * Longer → Try another → Use this text (gold, the only forward
 * action) → Dismiss (text link) → Start over (smallest text link
 * at the foot). Previous variants stay beneath as collapsed cards
 * (`Draft {n}`), max two stored per exchange — a third replaces
 * the oldest, and the card says so.
 *
 * Approve stays disabled until the stream finishes with
 * `validated: true` — except a host-edited draft, whose words are
 * the host's own and are approvable (an invitation over 200 chars
 * still disables it: the column is the backstop, and the count
 * shows the overage).
 *
 * The `[Guest Name]` / `[اسم الضيف]` placeholder literals are
 * duplicated here (Stage 1 precedent for small shared literals —
 * the boundary forbids importing them from `src/features/ai/`).
 */
"use client";

import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import type {
  AiDraftCardData,
  AiDraftCardProps,
  AiPanelKind,
  AiPanelTone,
} from "@/lib/ai-panel-types";

export type { AiDraftCardData, AiDraftCardProps } from "@/lib/ai-panel-types";

function placeholderFor(lang: "en" | "ar"): string {
  return lang === "ar" ? "[اسم الضيف]" : "[Guest Name]";
}

export function AiDraftCard({
  draft,
  eventName,
  streaming,
  onEdit,
  onTone,
  onShorterLonger,
  onTryAnother,
  onApprove,
  onDismiss,
  onStartOver,
  onRestoreVariant,
  onCopyNote,
  onView,
}: AiDraftCardProps) {
  const { dict, lang } = useLang();
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(draft.text);
  const placeholder = placeholderFor(lang);
  const hasPlaceholder = draft.text.includes(placeholder);
  const body = hasPlaceholder ? draft.text.split(placeholder).join("").trim() : draft.text;
  const overCharCap = draft.kind === "invitation" && draft.text.length > 200;
  const approveDisabled = streaming || (!draft.validated && !draft.edited) || overCharCap;

  if (draft.dismissed) {
    return <p className="text-sm opacity-70">{dict.aiPanelDismissedNote}</p>;
  }

  if (draft.landed) {
    // The landed line carries its own View word in brackets
    // (AR-COPY §0: the verb agrees with the noun — شوفها / شوفه).
    const landedText =
      draft.landed === "invite"
        ? dict.aiPanelLandedInvite
        : draft.landed === "reminder"
          ? dict.aiPanelLandedReminder
          : draft.landed === "thankYou"
            ? dict.aiPanelLandedThankYou
            : draft.landed === "story"
              ? dict.aiPanelLandedStory
              : draft.landed === "programme"
                ? dict.aiPanelLandedProgramme
                : dict.aiPanelCopiedTeamNote;
    const parts = landedText.split(/\[(View|شوفها|شوفه)\]/);
    const viewWord = parts.length >= 3 ? parts[1] : null;
    return (
      <p className="text-sm">
        {parts[0]}
        {viewWord && draft.landed !== "note" && (
          <button type="button" onClick={onView} className="font-semibold underline">
            {viewWord}
          </button>
        )}
        {parts[2] ?? ""}
      </p>
    );
  }

  const chipStyle = {
    borderColor: "var(--gold-hairline-strong)",
    color: "var(--brand-ivory)",
  } as const;

  return (
    <div>
      <p className="text-xs opacity-70">{dict.aiWriteDraftIntro}</p>
      <div className="ai-draft-card mt-2 p-4" style={{ opacity: draft.partial ? 0.7 : 1 }}>
        <p className="text-center font-serif text-lg">{eventName}</p>
        {hasPlaceholder && (
          <p className="mt-1 text-center font-script text-2xl">{placeholder}</p>
        )}
        {editing ? (
          <textarea
            value={editText}
            onChange={(e) => {
              setEditText(e.target.value);
              onEdit(e.target.value);
            }}
            rows={6}
            className="mt-2 w-full rounded-lg border bg-white px-3 py-2 font-serif text-base"
            style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--ticket-ink)" }}
            aria-label={dict.aiPanelEditDraft}
          />
        ) : (
          <p className="mt-2 whitespace-pre-wrap font-serif text-base leading-relaxed">
            {streaming && !body ? dict.aiPanelStillWriting : body}
          </p>
        )}
        <p className="mt-3 text-right text-xs opacity-60">
          {dict.aiWriteCharCount.replace("{n}", String(draft.text.length))}
        </p>
      </div>
      {draft.partial && (
        <p className="mt-2 text-xs opacity-80">{dict.aiPanelPartialNote}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={streaming}
          onClick={() => {
            if (editing) {
              setEditing(false);
            } else {
              setEditText(draft.text);
              setEditing(true);
            }
          }}
          className="rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          style={chipStyle}
        >
          {editing ? dict.done : dict.aiPanelEditDraft}
        </button>
        <span className="flex gap-1" role="group" aria-label={dict.aiWriteToneLabel}>
          {(
            [
              ["warm", dict.aiWriteToneWarm],
              ["formal", dict.aiWriteToneFormal],
              ["joyful", dict.aiWriteToneJoyful],
            ] as const
          ).map(([tone, label]) => (
            <button
              key={tone}
              type="button"
              disabled={streaming}
              onClick={() => onTone(tone)}
              aria-pressed={draft.tone === tone}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              style={{
                ...chipStyle,
                background: draft.tone === tone ? "var(--gold-hairline)" : "transparent",
              }}
            >
              {label}
            </button>
          ))}
        </span>
        <button
          type="button"
          disabled={streaming}
          onClick={() => onShorterLonger("shorter")}
          className="rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          style={chipStyle}
        >
          {dict.aiWriteShorter}
        </button>
        <button
          type="button"
          disabled={streaming}
          onClick={() => onShorterLonger("longer")}
          className="rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          style={chipStyle}
        >
          {dict.aiWriteLonger}
        </button>
        <button
          type="button"
          disabled={streaming}
          onClick={onTryAnother}
          className="rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          style={chipStyle}
        >
          {dict.aiWriteRegenerate}
        </button>
      </div>
      {draft.variants.length > 0 && (
        <div className="mt-2 space-y-1">
          {draft.variants.map((v) => (
            <button
              key={v.n}
              type="button"
              disabled={streaming}
              onClick={() => onRestoreVariant(v.n)}
              className="block w-full rounded-lg border px-3 py-2 text-left text-xs opacity-70 disabled:opacity-40"
              style={{ borderColor: "var(--gold-hairline)" }}
            >
              {dict.aiWriteVariantLabel.replace("{n}", String(v.n))} —{" "}
              {v.text.slice(0, 60)}
              {v.text.length > 60 ? "…" : ""}
            </button>
          ))}
          {draft.variantLimitShown && (
            <p className="text-xs opacity-60">{dict.aiWriteVariantLimit}</p>
          )}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={draft.kind === "note" ? onCopyNote : onApprove}
          disabled={approveDisabled}
          className="btn-primary rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-40"
        >
          {dict.aiWriteApprove}
        </button>
        <button
          type="button"
          disabled={streaming}
          onClick={onDismiss}
          className="text-xs underline opacity-70 disabled:opacity-40"
        >
          {dict.aiPanelDismiss}
        </button>
        <button
          type="button"
          disabled={streaming}
          onClick={onStartOver}
          className="text-xs underline opacity-50 disabled:opacity-40"
        >
          {dict.aiWriteStartOver}
        </button>
      </div>
    </div>
  );
}
