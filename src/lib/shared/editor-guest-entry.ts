/**
 * Editor guest entry — what the preview really is, and the one
 * plain send step after it (slice A, worlds-editor).
 *
 * Research bar (study, never copy): benchmark editors keep a
 * clear canvas, ONE primary action, and a preview that is the
 * real output. Waheed: emotion first (the invitation itself is
 * the hero), one distinct element + one next step, choice diet.
 *
 * Truth rules this file enforces in copy:
 * - The preview is exactly what relatives/guests open ONLY once
 *   the edit has saved; while saving or after a failed save the
 *   words say so, never claim the link already shows it.
 * - The one general link is offered for opening/copying/sending
 *   only when it truly opens the invitation (general mode and
 *   open). Private-link and closed-link events get plain words
 *   and the right door instead of a dead link.
 * - Sending is always the host's own tap. Nothing here sends.
 *
 * Local bilingual copy (platform-map pattern) so the i18n
 * dictionaries stay untouched by this slice. Language-pure:
 * English words only in EN, Arabic only in AR.
 */

export type EditorSaveState = "idle" | "saving" | "saved" | "failed";
export type EditorVariant = "wedding" | "occasion";
export type GuestEntryState =
  | "general-open"
  | "general-closed"
  | "private"
  | "unknown";

export interface EditorGuestEntryInput {
  linkMode?: string | null;
  generalOpen?: boolean | null;
  saveState: EditorSaveState;
  variant: EditorVariant;
  /** Wedding film switched off: guests open the plain invitation. */
  filmOff?: boolean;
}

export interface EditorGuestEntry {
  state: GuestEntryState;
  /** True only when the one link really opens the invitation. */
  shareable: boolean;
  /** Line under the preview heading: how true the preview is now. */
  truth: string;
  heading: string;
  line: string;
  filmOffLine: string | null;
  openRealLabel: string;
  guestListLabel: string;
  linksLabel: string;
}

const COPY = {
  en: {
    truthWedding: "This is exactly what your relatives open on their phones.",
    truthOccasion: "This is exactly what your guests open on their phones.",
    truthSaving:
      "Saving your newest change — relatives open this version once it says saved.",
    truthSavingOccasion:
      "Saving your newest change — guests open this version once it says saved.",
    truthFailed:
      "This preview has a change that did not save yet — relatives still open the previous version.",
    truthFailedOccasion:
      "This preview has a change that did not save yet — guests still open the previous version.",
    headingWedding: "Ready to send it to your relatives?",
    headingOccasion: "Ready to send it to your guests?",
    lineGeneral:
      "Send the one link yourself and everyone opens this invitation. Later edits save on that same link — nothing is sent for you.",
    lineClosed:
      "Your one link is closed right now, so relatives who tap it will not reach the invitation. Open it from the invitation links on your event page before sending.",
    lineClosedOccasion:
      "Your one link is closed right now, so guests who tap it will not reach the invitation. Open it from the invitation links on your event page before sending.",
    linePrivate:
      "Each person has their own private link, so there is no one link to send here. Send each relative their own link from your guest list.",
    linePrivateOccasion:
      "Each person has their own private link, so there is no one link to send here. Send each guest their own link from your guest list.",
    filmOff:
      "The film is off, so relatives open the plain invitation. Turn the film on above to preview and send the full one.",
    openReal: "Open the real invitation",
    guestList: "Open the guest list",
    links: "Open the invitation links",
  },
  ar: {
    truthWedding: "ده بالظبط اللي أهلكم هيفتحوه على موبايلاتهم.",
    truthOccasion: "ده بالظبط اللي ضيوفكم هيفتحوه على موبايلاتهم.",
    truthSaving:
      "بنحفظ أحدث تعديل — أهلكم هيفتحوا النسخة دي أول ما يظهر إنها اتحفظت.",
    truthSavingOccasion:
      "بنحفظ أحدث تعديل — ضيوفكم هيفتحوا النسخة دي أول ما يظهر إنها اتحفظت.",
    truthFailed:
      "المعاينة دي فيها تعديل لسه ما اتحفظش — أهلكم لسه بيفتحوا النسخة اللي قبلها.",
    truthFailedOccasion:
      "المعاينة دي فيها تعديل لسه ما اتحفظش — ضيوفكم لسه بيفتحوا النسخة اللي قبلها.",
    headingWedding: "جاهزين تبعتوها لأهلكم؟",
    headingOccasion: "جاهزين تبعتوها لضيوفكم؟",
    lineGeneral:
      "ابعتوا الرابط الواحد بنفسكم وكل الناس هتفتح الدعوة دي. أي تعديل بعد كده بيتحفظ على نفس الرابط — ومفيش حاجة بتتبعت لوحدها.",
    lineClosed:
      "الرابط الواحد مقفول دلوقتي، فأهلكم لو داسوا عليه مش هيوصلوا للدعوة. افتحوه من روابط الدعوة في صفحة المناسبة قبل ما تبعتوه.",
    lineClosedOccasion:
      "الرابط الواحد مقفول دلوقتي، فضيوفكم لو داسوا عليه مش هيوصلوا للدعوة. افتحوه من روابط الدعوة في صفحة المناسبة قبل ما تبعتوه.",
    linePrivate:
      "كل شخص له رابطه الخاص، فمفيش رابط واحد يتبعت من هنا. ابعتوا لكل واحد من أهلكم رابطه من قائمة الضيوف.",
    linePrivateOccasion:
      "كل شخص له رابطه الخاص، فمفيش رابط واحد يتبعت من هنا. ابعتوا لكل ضيف رابطه من قائمة الضيوف.",
    filmOff:
      "الفيلم مقفول، فأهلكم هيفتحوا الدعوة البسيطة. شغّلوا الفيلم من فوق عشان تشوفوا الدعوة الكاملة وتبعتوها.",
    openReal: "افتحوا الدعوة الحقيقية",
    guestList: "افتحوا قائمة الضيوف",
    links: "افتحوا روابط الدعوة",
  },
} as const;

export function editorGuestEntry(
  input: EditorGuestEntryInput,
  lang: "en" | "ar",
): EditorGuestEntry {
  const c = COPY[lang];
  const wedding = input.variant === "wedding";
  const state: GuestEntryState =
    input.linkMode == null
      ? "unknown"
      : input.linkMode !== "general"
        ? "private"
        : input.generalOpen
          ? "general-open"
          : "general-closed";
  const truth =
    input.saveState === "saving"
      ? wedding
        ? c.truthSaving
        : c.truthSavingOccasion
      : input.saveState === "failed"
        ? wedding
          ? c.truthFailed
          : c.truthFailedOccasion
        : wedding
          ? c.truthWedding
          : c.truthOccasion;
  const line =
    state === "general-open"
      ? c.lineGeneral
      : state === "general-closed"
        ? wedding
          ? c.lineClosed
          : c.lineClosedOccasion
        : wedding
          ? c.linePrivate
          : c.linePrivateOccasion;
  return {
    state,
    shareable: state === "general-open",
    truth,
    heading: wedding ? c.headingWedding : c.headingOccasion,
    line,
    filmOffLine: input.filmOff ? c.filmOff : null,
    openRealLabel: c.openReal,
    guestListLabel: c.guestList,
    linksLabel: c.links,
  };
}
