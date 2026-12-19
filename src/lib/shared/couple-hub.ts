/**
 * Couple hub — pure leaf (shape S7, plan §4.5).
 *
 * The couple's invitation is one connected subject, not five
 * rooms: invitation · guests & replies · hall & seats (only when
 * opted in) · share · prepared for you. This leaf owns ONLY the
 * connection facts, unit-testable without a DOM:
 *
 * - Which parts exist. Capability follows DATA (venue set = hall
 *   part; tables = seating words; door_mode qr = door words;
 *   meals = catering counts). An off feature is ABSENT — never a
 *   greyed ghost, never internal-state copy.
 * - The named combination (confirmation-only / hall-view-no-qr /
 *   flagship / mixed) from the persona-true matrix.
 * - Counts: the SAME stats object the dashboard polls (server
 *   eventStats, people not groups) feeds guests, catering and
 *   hall — RSVP replies are the catering numbers, no re-entry.
 * - sharePreview: the ONE title/description source for the hub's
 *   share card and the general link's chat (OG) preview, so
 *   editing name/date/place anywhere updates both together.
 *
 * Vocabulary may branch on the occasion label (confirmation
 * occasions get the hub; company/conference dashboards are S8's
 * places, unchanged). Behaviour never branches on the label.
 */
import { isConfirmationOccasion, isHallViewOnly } from "./persona-defaults";

export interface CoupleHubStats {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  meals: Record<string, number>;
}

export interface CoupleHubInput {
  eventId: string;
  eventName: string;
  eventDate: string;
  eventType: string | null | undefined;
  venueId: string | null | undefined;
  venueName: string | null;
  tableCount: number;
  doorMode: string | null | undefined;
  mealOptions: readonly string[];
  linkMode: string | null | undefined;
  stats: CoupleHubStats | null;
  /** People holding seats (guests' seats, same poll as stats). */
  seatedPeople: number;
  settingsHref: string;
}

export type HubPartId = "invitation" | "guests" | "hall" | "share" | "prepared";

export interface HubPart {
  id: HubPartId;
  href: string;
  /** Hall part only: true = seat picking exists, false = look-only. */
  seating?: boolean;
}

export type HubCombination =
  | "confirmation-only"
  | "hall-view-no-qr"
  | "flagship"
  | "mixed";

export interface CoupleHubModel {
  show: boolean;
  combination: HubCombination;
  parts: HubPart[];
  guestViewHref: string;
  /** Door/QR words may appear (door_mode qr data only). */
  doorWords: boolean;
  counts: { confirmed: number; declined: number; pending: number };
  mealCounts: { meal: string; count: number }[];
  seatedPeople: number;
}

export function coupleHubModel(input: CoupleHubInput): CoupleHubModel {
  const hasHall = input.venueId != null;
  const seating = hasHall && input.tableCount > 0;
  const doorWords = input.doorMode === "qr";
  const combination: HubCombination =
    !hasHall && !doorWords && input.mealOptions.length === 0
      ? "confirmation-only"
      : isHallViewOnly({ venueId: input.venueId, tableCount: input.tableCount }) &&
          !doorWords
        ? "hall-view-no-qr"
        : seating && doorWords && input.mealOptions.length > 0
          ? "flagship"
          : "mixed";
  const parts: HubPart[] = [
    { id: "invitation", href: input.settingsHref },
    { id: "guests", href: "#dashboard-guests" },
    ...(hasHall
      ? [{ id: "hall" as const, href: seating ? "#dashboard-seating" : "#dashboard-tonight", seating }]
      : []),
    { id: "share", href: "#dashboard-share" },
    { id: "prepared", href: "/prepared" },
  ];
  const stats = input.stats;
  return {
    show: isConfirmationOccasion(input.eventType),
    combination,
    parts,
    guestViewHref: `/events/${input.eventId}/guest-view`,
    doorWords,
    counts: {
      confirmed: stats?.confirmed ?? 0,
      declined: stats?.declined ?? 0,
      pending: stats?.pending ?? 0,
    },
    mealCounts: input.mealOptions.map((meal) => ({
      meal,
      count: stats?.meals[meal] ?? 0,
    })),
    seatedPeople: input.seatedPeople,
  };
}

/**
 * The share preview as guests' chat apps show it — one builder
 * for the hub card and the general-link OG metadata. Title is
 * the occasion's own name; description is date · place, place
 * absent (never a placeholder) when there is no hall.
 */
export function sharePreview(input: {
  eventName: string;
  dateLabel: string;
  venueName: string | null;
}): { title: string; description: string } {
  return {
    title: input.eventName,
    description: input.venueName
      ? `${input.dateLabel} · ${input.venueName}`
      : input.dateLabel,
  };
}

/** Component-local bilingual copy (dict caps; purity pinned). */
export const HUB_COPY = {
  hubTitle: { en: "Your invitation, connected", ar: "دعوتكم، كلها في مكان واحد" },
  guestView: { en: "See it as your guests", ar: "شاهدوها كما يراها ضيوفكم" },
  guestViewWhy: {
    en: "The real invitation with your names — tap the seal. Nothing is recorded.",
    ar: "الدعوة الحقيقية بأسمائكم — المسوا الختم. لا يُسجَّل شيء.",
  },
  invitation: { en: "Invitation", ar: "الدعوة" },
  invitationWhy: { en: "Names, photos, programme", ar: "الأسماء والصور والبرنامج" },
  guests: { en: "Guests & replies", ar: "الضيوف والردود" },
  hall: { en: "Hall & seats", ar: "القاعة والمقاعد" },
  hallLook: { en: "Guests see the hall", ar: "الضيوف يرون القاعة" },
  share: { en: "Share", ar: "المشاركة" },
  shareWhy: { en: "What guests see in chat", ar: "ما يراه الضيوف في المحادثة" },
  prepared: { en: "Prepared for you", ar: "مُجهَّز لكم" },
  preparedWhy: { en: "Reminders wait for your word", ar: "التذكيرات تنتظر كلمتكم" },
  confirmed: { en: "confirmed", ar: "أكّدوا" },
  pending: { en: "waiting", ar: "في الانتظار" },
  declined: { en: "can't come", ar: "اعتذروا" },
  seated: { en: "seated", ar: "لهم مقاعد" },
  doorQr: { en: "Entry by QR at the door", ar: "الدخول برمز QR عند الباب" },
  editNames: { en: "Edit name & date", ar: "تعديل الاسم والتاريخ" },
  save: { en: "Save", ar: "حفظ" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  nameLabel: { en: "Your names", ar: "أسماؤكم" },
  dateLabel: { en: "Date & time", ar: "التاريخ والوقت" },
  placeEdit: { en: "Change the place", ar: "تغيير المكان" },
  updatesEverywhere: {
    en: "One edit updates the invitation, the share preview and the guest view together.",
    ar: "تعديل واحد يحدّث الدعوة ومعاينة المشاركة ومنظر الضيف معًا.",
  },
  sampleBadge: { en: "Sample — your invitation", ar: "نموذج — دعوتكم" },
  sampleReply: {
    en: "Guests reply here. This sample records nothing.",
    ar: "الضيوف يردّون هنا. هذا النموذج لا يسجّل شيئًا.",
  },
  backToHub: { en: "Back to your occasion", ar: "عودة إلى مناسبتكم" },
} as const;

export type HubCopyKey = keyof typeof HUB_COPY;
