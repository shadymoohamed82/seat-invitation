/**
 * Rebuild38 studio copy — local EN/AR pairs for the flow
 * words the shared dictionary does not carry. Language purity: EN English only, AR Arabic only.
 * Every line is one plain instruction or one honest state —
 * no internal feature names, no repeated reassurance.
 */
import type { Lang } from "@/lib/i18n-client";

export const STUDIO_COPY = {
  en: {
    title: "Make your invitation",
    sub: "Names, a look, a date — then publish. Everything else is your choice, and nothing is sent for you.",
    notYet: "Not yet",
    addDatePlace: "Add the date",
    optional: "optional",
    required: "needed to publish",
    missingNames: "Add the names",
    missingDate: "Add the date",
    missingBoth: "Add the names and the date to publish",
    readyToPublish: "Ready — publish when you are",
    changePhoto: "Change photo",
    photoWorking: "Preparing your photo…",
    datePast: "That date has passed — pick a day still to come.",
    nameNeeded: "Your guests need to know whose night this is.",
    undo: "Undo",
    removedRow: "Programme row removed.",
    row: "Row",
    setupTitle: "Your setup",
    proLink: "Hall, seating, meals or a door team? Open the professional setup",
    stillNeeded: "Still needed before publishing:",
    sampleBoth: "Sample names and date — yours will replace them",
    sampleNames: "Sample names — yours will replace them",
    sampleDate: "Sample date — yours will replace it",
    toolsLabel: "Invitation tools",
    dragHint: "Drag the handle to reorder, or focus it and use the arrow keys.",
  },
  ar: {
    title: "اعمل دعوتك",
    sub: "الأسامي والشكل والتاريخ — وبعدين انشر. كل حاجة تانية اختيارك، ومفيش حاجة بتتبعت مكانك.",
    notYet: "لسه",
    addDatePlace: "حط التاريخ",
    optional: "اختياري",
    required: "لازم عشان تنشر",
    missingNames: "حط الأسامي",
    missingDate: "حط التاريخ",
    missingBoth: "حط الأسامي والتاريخ عشان تنشر",
    readyToPublish: "جاهزة — انشر لما تكون جاهز",
    changePhoto: "غيّر الصورة",
    photoWorking: "بنجهّز صورتك…",
    datePast: "التاريخ ده عدّى — اختار يوم لسه جاي.",
    nameNeeded: "ضيوفك محتاجين يعرفوا دي ليلة مين.",
    undo: "رجّع",
    removedRow: "اتشالت فقرة من البرنامج.",
    row: "فقرة",
    setupTitle: "إعدادك",
    proLink: "Hall, seating, meals or a door team? Open the professional setup",
    stillNeeded: "لسه ناقص قبل النشر:",
    sampleBoth: "أسامي وتاريخ للتجربة — أساميك وتاريخك هياخدوا مكانهم",
    sampleNames: "أسامي للتجربة — أساميك هتاخد مكانها",
    sampleDate: "تاريخ للتجربة — تاريخك هياخد مكانه",
    toolsLabel: "أدوات الدعوة",
    dragHint: "اسحب المقبض عشان ترتّب، أو ركّز عليه واستخدم الأسهم.",
  },
} as const satisfies Record<Lang, Record<string, string>>;

export type StudioCopy = (typeof STUDIO_COPY)[Lang];
