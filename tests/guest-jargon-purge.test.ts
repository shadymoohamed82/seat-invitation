/**
 * Guest jargon purge (Shady: "'no QR' copy meaningless to guest").
 * Every guest/visitor-facing string — invitation, landing, persona
 * doors, template gallery + sample, open-your-event journey — speaks
 * human words in EN and AR. Internal terms (no QR, confirmation only,
 * general/private link, name-list, entry code, module/preset/flag/
 * funnel/publish/dashboard/draft/activation…) may live on host, door
 * and operator surfaces, where they are precise; they must never
 * reach a guest or a first-time visitor. Behaviour and persona-true
 * combinations are unchanged — only the words moved.
 */
import { describe, expect, it } from "vitest";
import { dicts } from "@/lib/i18n";
import type { Dict } from "@/lib/i18n-core";

/** Keys rendered on guest or visitor surfaces (audited by usage). */
const GUEST_VISITOR_KEYS = [
  "activationAwaitingBody",
  "activationCodeIssuedTitle",
  "activationCodeLabel",
  "activationHaveCode",
  "activationStepCode",
  "aiCreateDoorNameList",
  "homeJourneyCard",
  "hallWorldRow2What",
  "confWorldRow3What",
  "galleryHallsWhat",
  "aiCreateLinkGeneral",
  "aiCreateLinkPrivate",
  "approvalModeMapLine",
  "askApprovalDone",
  "askApprovalWaiting",
  "askChipApproval",
  "askDisclosure",
  "chipConfirmationOnly",
  "chipDoorNameList",
  "chipDoorQr",
  "chipGeneralLink",
  "chipLinksGeneral",
  "chipLinksPrivate",
  "chipLinksPrivateHousehold",
  "chipNameListDoor",
  "chipPickApproval",
  "chipPrivateLinks",
  "chipQrDoor",
  "comingCountHint",
  "confWorldRow1What",
  "confWorldRow2What",
  "confirmDoorNameList",
  "confirmSimple",
  "demoUseSetupWhat",
  "designCatalogueWhat",
  "dialApproval",
  "dialDeadlinePassedGuest",
  "dialInstant",
  "doorModeNameList",
  "doorModeQr",
  "duplicateWhat",
  "entryCode",
  "errAccountRequiredWhy",
  "errActivationExpiredNext",
  "errActivationInvalidWhy",
  "errActivationUsedNext",
  "errDraftCapTitle",
  "errDraftCapWhy",
  "errDraftLimitTitle",
  "errDraftLimitWhy",
  "errGeneralClosedWhy",
  "errHoldPendingNext",
  "errHoldPendingWhy",
  "eventTypeBabyShowerDesc",
  "eventTypeBirthdayDesc",
  "eventTypeConferenceDesc",
  "eventTypeEngagementDesc",
  "eventTypeGraduationDesc",
  "eventTypeHennaDesc",
  "eventTypeKatbKitabDesc",
  "eventTypeOpenHouseDesc",
  "eventTypeStandingReceptionDesc",
  "eventTypeWeddingDesc",
  "exploreDemo",
  "filmPhase",
  "fromGeneralLink",
  "frozenChange",
  "frozenMeal",
  "gallerySeeSample",
  "galleryWhat",
  "generalLink",
  "generalLinkClosed",
  "generalLinkClosedWhy",
  "generalLinkOpen",
  "hallViewHint",
  "hallWorldRow3What",
  "heroDemoWhat",
  "heroTryDemo",
  "holdExplainer",
  "homeIntro",
  "invalidLinkWhy",
  "journeyLifetimeEditNote",
  "journeyStepOpenWhat",
  "journeyStepStart",
  "journeyStepStartWhat",
  "journeyTitle",
  "journeyWhat",
  "landingLiveDemoWhat",
  "landingLostLink",
  "linkMode",
  "linkPrivateGuide",
  "mealNoneHint",
  "noHallLine",
  "occasionWeddingWhat",
  "occasionsWhat",
  "openEventDashboard",
  "openEventDoneBody",
  "openEventDraftBadge",
  "openEventLineDoor",
  "openEventLineLinks",
  "openEventNotYet",
  "openEventSaved",
  "personaCompaniesWhat",
  "personaConferencesWhat",
  "personaFrontDoorWhat",
  "personaHallsWhat",
  "personaWeddingsWhat",
  "privatePerGuest",
  "profileDefaultDoor",
  "profileDoorNameList",
  "profileDoorQr",
  "recoverCodeWhy",
  "recoverHaveCode",
  "recoverHaveCodeWhy",
  "recoverTitle",
  "registerWallBody",
  "resendNeedNameCode",
  "resendNoMatch",
  "resendWhy",
  "samplePreviewBadge",
  "samplePreviewCardWhat",
  "samplePreviewConfirmationWhat",
  "samplePreviewDeclinedWhat",
  "samplePreviewSeatWhat",
  "samplePreviewStepConfirmation",
  "samplePreviewWhat",
  "seatCap",
  "seatingOffWhat",
  "starterAnnualDinnerDesc",
  "starterBabyShowerDesc",
  "starterBirthdayDesc",
  "starterConferenceDesc",
  "starterEngagementDesc",
  "starterGraduationDesc",
  "starterHennaDesc",
  "starterKatbKitabDesc",
  "starterStandingReceptionDesc",
  "starterWeddingDesc",
  "taglineSub",
  "templatesNeedsSignIn",
  "templatesPreviewApproval",
  "templatesPreviewAutoApprove",
  "templatesPreviewDoor",
  "templatesPreviewGeneralOpen",
  "templatesPreviewLink",
  "templatesPreviewPick",
  "templatesPreviewSeatCap",
  "templatesPreviewSeatCapNone",
  "templatesPreviewSeatingNoHall",
  "templatesPreviewSeatingOff",
  "templatesPreviewSeatingOffNote",
  "templatesPreviewSeatingOn",
  "templatesSeatingOff",
  "templatesStartersHint",
  "ticketCodeIfAsked",
  "ticketConfirmedSimple",
  "ticketTellName",
  "ticketTellNameSeatless",
  "vipNeedsSeating",
  "waitingApprovalNext",
  "waitingApprovalTitle",
  "waitingApprovalWhy",
  "waitingDeclined",
  "waitingExpectation",
  "waitingSoon",
  "weddingNameListNote",
] as const;

const EN_JARGON =
  /no QR|QR door|confirmation only|general link|private links?|name-list|name list|entry code|seat cap|link mode|door mode|approval mode|check-in only|\bmodule\b|\bpreset\b|\bflag\b|\bfunnel\b|\bpublish|dashboard|private draft|activation code|creation form|defaults follow|one price|spreadsheet|counts nowhere|venue-numbers|numbers deadline|shortfall|general admission/i;
const AR_JARGON =
  /رابط عام|روابط خاصة|رابط خاص|من غير رمز|قائمة الأسماء|قايمة أسماء|كود الدخول|رمز الدخول|لوحة التحكم|مسودة|تفعيل|انشر|النشر|افتراضيات|نموذج الإنشاء|دخول بالرمز|باب برمز|وضع الباب/;

describe("guest/visitor copy carries no internal jargon", () => {
  it("English guest/visitor strings are human words", () => {
    for (const key of GUEST_VISITOR_KEYS) {
      const value = (dicts.en as Dict)[key];
      expect(value, `en.${key}`).not.toMatch(EN_JARGON);
    }
  });
  it("Arabic guest/visitor strings are human words", () => {
    for (const key of GUEST_VISITOR_KEYS) {
      const value = (dicts.ar as Dict)[key];
      expect(value, `ar.${key}`).not.toMatch(AR_JARGON);
    }
  });
  it("the wedding promise is said warmly, not as an absence", () => {
    // Starter card (slice B distinct occasion language): one link, no badge jargon;
    // the nothing-to-show promise is pinned on persona + event-type copy.
    expect(dicts.en.starterWeddingDesc).toContain("one link");
    expect(dicts.en.starterWeddingDesc).not.toContain("no QR");
    expect(dicts.en.eventTypeWeddingDesc).toContain("nothing to show at the door");
    expect(dicts.en.personaWeddingsWhat).toContain("nothing to show at the door");
    expect(dicts.en.chipConfirmationOnly).toBe("Guests simply confirm");
    expect(dicts.ar.chipConfirmationOnly).toContain("بيأكدوا حضورهم");
    expect(dicts.en.chipGeneralLink).toBe("One link for everyone");
    expect(dicts.en.chipNameListDoor).toBe("Name at the door");
  });
});
