# Invitation editor journey (UX-B)

Base head `3f4b189` + SaaS package tree. Audit first; prior slices
(numbered section editor, live preview, tap-to-edit, autosave/undo,
editor guest entry, template journey strip, specialized worlds) were
not redone.

## Diagnosis — first-time wedding host in Settings

1. **No map.** Settings opened with an edit-anytime/link-lifetime
   card, then a long form. The invitation editor (names, photos,
   story) sits at the very bottom of the Event group, after hall,
   look, identity, meals, questions and place/map; the share step
   lives inside it. Nothing said "start here, then this, then share".
2. **Two save models, never stated together.** The editor autosaves;
   the rest of Settings saves with the bottom Save button; the side
   preview saves on tap. A new host could edit the name at the top,
   leave without saving, and believe guests saw it.
3. **Preview/share had no address.** No anchors, so nothing could
   link a host straight to "see it as guests" or "share".
4. **Long names at 390px.** The side preview name was fixed
   `text-4xl` with only `break-words`; a long single-word Arabic or
   English name could overflow. Tap-to-edit date/text targets were
   under 44px tall.
5. **Name field direction.** The name input had no `dir="auto"`, so
   an Arabic name typed in the English UI aligned wrongly.
6. Already fine, left alone: RSVP instant/approval dial with plain
   help, tap-to-edit in the real preview, autosave/undo, manual
   copy/WhatsApp share, private/closed-link plain words, meal boxes
   stacking at 390px.

## Changes

- `src/components/settings/InvitationJourneyGuide.tsx` (new):
  numbered tappable map at the top of Settings — Names and date →
  Design and photos → Guest replies → See it as guests see it →
  Share the link yourself (non-editor events: names → design →
  words → replies; never editor-only anchors). States both save
  models and that nothing is sent automatically. Component-local
  bilingual copy, one language rendered, no dictionary growth.
- `src/app/events/[id]/settings/page.tsx`: guide wired above the
  edit-anytime note, editor-host decided by event type.
- `InvitationEditorShell.tsx`: always-rendered `#editor-preview`
  and `#editor-share` anchors (share anchor wraps the guest entry,
  so it exists even when link mode is unknown) + scroll margin.
- `SettingsGuestPreview.tsx`: `overflow-wrap:anywhere`, long names
  shrink, 44px tap targets.
- `SettingsDetailsSection.tsx`: `dir="auto"` on the name field,
  scroll margins on name/date/invite anchors.
- `tests/ux-editor-journey.test.ts`: step order, anchor existence,
  language purity, manual-sending words, long-name/44px pins.

## Not done / leftover

- Reordering the editor above hall/meals/questions needs
  `SettingsForm.tsx` (not owned this slice) — the guide's jump
  chips mitigate; the reorder is the named leftover.
- Anything inside `InvitationEditor.tsx` / `WeddingFilmSection.tsx`
  (SaaS-owned this round) untouched.
- No flag flips, no automatic sending, wedding default stays one
  link with invitation + RSVP; hall/seating/QR remain opt-ins with
  no ghost steps. Verdict FIX-closer, not PASS — Shady's phone
  judgement remains the pass.
