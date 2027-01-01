/**
 * Transform5 dead-keys slice — proven-dead dictionary keys removed.
 *
 * Method (2026-12-21, base fffd9fb): the dictionaries hold 3,190 keys
 * each (the spec's 2,965 counted line-start keys only; inline keys on
 * shared lines were missed). Every key was checked as a whole word
 * against all of src/ + tests/ + scripts/ (dictionaries excluded):
 * 169 keys absent from src, 108 absent from src AND tests (spec said
 * ~93 on the smaller count). Those 108 are deleted here, en+ar pairs.
 *
 * Dynamic dict[...] access was traced before deleting:
 * - Every dict[labelKey]-style site reads a literal key table typed
 *   keyof Dict (or Record<..., string> with literal values):
 *   starterNameKey/starterDescKey, eventTypeNameKey/DescKey,
 *   FUNNEL/SEVERITY/RISK/ACTION_DICT_KEY, REFUSAL_KEY, LOGO_ERROR_KEY,
 *   SECTION_LABEL, STEP_LABEL, CHIP_LABEL, LABEL/VERB, occasion
 *   worlds, template samples, studio guide, lifecycle keys,
 *   linkLifetimeKey, nightHeadline — the key name itself therefore
 *   appears in src and the word check already keeps it.
 * - The ONE constructed family is ai-classify: `aiPanel` +
 *   Capitalised CHIP_MAP key (chipHomeInvitation ->
 *   aiPanelChipHomeInvitation, ...). All 13 constructed keys are
 *   pinned present below; none was in the dead set. aiPanelCreateEvent
 *   is NOT reachable that way (constructed keys all start aiPanelChip).
 * - Prefix-iteration tests (trust, landing/recover prefixes) iterate what
 *   exists; counts stay above their floors (trust 36 -> 21 > 20).
 * - Several dead values survive as in-component copy (privacy page
 *   COPY, prepared-copy, DoorCredentialPanel) — superseded dict
 *   entries, not dict reads. translateKnownMessage's
 *   Object.values(dict) pass-through is the one theoretical reader of
 *   any value; no stored error equals a deleted value (checked exact
 *   quoted occurrences; the "Pick an event first" API sentence is a
 *   longer string than the deleted pickEventFirst value).
 *
 * Test-only keys (61 absent from src but read by tests, e.g.
 * settingsGroup*, landingDoorTeam, heroDemoWhat) were KEPT then:
 * deleting them meant rewriting those proofs. Lane C (2026-12-23)
 * did that rewrite for the last four menu words (menuOverview /
 * menuHall / menuShare / menuDoor — the rooms are Home · Guests ·
 * Invitation · Night now, closed labelKey unions, no constructed
 * `menu`+suffix read in src), so they join DEAD below.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dicts } from "@/lib/i18n";

const DEAD = [
  "homeGuideIntro",
  "stillWaiting",
  "scanOrType",
  "welcomeBack",
  "pendingSync",
  "doorOfflineWaiting",
  "doorSetupOpenDoor",
  "doorLinkLabel",
  "doorLinkCreate",
  "doorLinkRevoke",
  "doorLinkCreated",
  "shareDoorMessage",
  "accountTitle",
  "accountWhat",
  "accountSignOut",
  "accountSignedInAs",
  "accountResetCodeSaved",
  "accountClaimWhat",
  "accountClaimed",
  "accountSessions",
  "accountRevoke",
  "accountCurrentDevice",
  "accountNewResetCode",
  "accountNewResetCodeWhat",
  "accountClaimNeedsProof",
  "remindWhat",
  "eventTheme",
  "themeHint",
  "themeLineGrand",
  "themeLineBlackGold",
  "themeLineGarden",
  "checkinScoped",
  "understoodTitle",
  "capacitySeatOne",
  "ticketPartyOf",
  "operatorColAccount",
  "operatorColStatus",
  "operatorColSource",
  "draftBadge",
  "draftPreviewWatermark",
  "draftStateLine",
  "filmDaysToGo",
  "filmFamilyName",
  "filmFamilyNameHint",
  "galleryDesignsLine",
  "checkinPickEventWhy",
  "pickEventFirst",
  "deadlineRuleDecline",
  "deadlineRuleApproveClean",
  "templatesDeleteError",
  "doorFindByName",
  "doorNameListBanner",
  "landingProofNoAccount",
  "landingProofSampleLabelled",
  "landingProofResets",
  "eventTypeSummaryHall",
  "hallDefaultsLine",
  "homeNoEvents",
  "identityMarkEffectiveDefault",
  "aiWriteRetoneNote",
  "aiPanelCreateEvent",
  "aiErrorTimeout",
  "aiErrorBudgetGuard",
  "aiCreateInputDescribe",
  "aiCreateConfirmDate",
  "aiCreateGotEstimate",
  "aiCreateChangedBack",
  "aiCreateBackToEvent",
  "aiCreateNoHallForNow",
  "aiCreateHallFits",
  "aiCreateNamedIt",
  "guestBulkRemoveConfirm",
  "guestBulkRemoveConfirmOne",
  "galleryAllPersonas",
  "worldNoteTitle",
  "calmReview",
  "choiceSections",
  "choiceCountdown",
  "choiceMap",
  "agentApprovalsWhat",
  "agentApprovalsSignIn",
  "trustPrivacyAccountTitle",
  "trustPrivacyAccountWhat",
  "trustPrivacyGuestsTitle",
  "trustPrivacyGuestsWhat",
  "trustPrivacySendingTitle",
  "trustPrivacySendingWhat",
  "trustPrivacyCookiesTitle",
  "trustPrivacyCookiesWhat",
  "trustPrivacyControlTitle",
  "trustPrivacyControlWhat",
  "trustPrivacyContactTitle",
  "trustHelpStartWhat",
  "trustHelpStartAction",
  "trustHelpGuestWhat",
  "trustHelpGuestAction",
  "studioGuideNextNames",
  "studioGuideNextDesign",
  "studioGuideNextShare",
  "studioGuideNextDetails",
  "studioGuideHide",
  "automationTitle",
  "automationWhat",
  "automationSignIn",
  "automationNextStep",
  "automationWaitingTitle",
  "automationInboxTitle",
  // Lane C 2026-12-23: test-only menu words, no src reader.
  "menuOverview",
  "menuHall",
  "menuShare",
  "menuDoor",
] as const;

// Constructed at runtime in src/lib/ai-classify.ts — never literal,
// always live. Pinned so a future cleanup cannot delete them.
const CONSTRUCTED_KEPT = [
  "aiPanelChipHomeInvitation",
  "aiPanelChipDashReminder",
  "aiPanelChipNewInvitation",
  "aiPanelChipNewVenue",
  "aiPanelChipNewDressCode",
  "aiPanelChipSettingsThankYou",
  "aiPanelChipSettingsDoorNote",
  "aiPanelChipSettingsInvitation",
  "aiPanelChipEditorStory",
  "aiPanelChipEditorStoryRewrite",
  "aiPanelChipEditorProgramme",
  "aiPanelChipEditorProgrammeImprove",
  "aiPanelChipGuestsReminder",
] as const;

describe("Transform5 — proven-dead dict keys are gone (en+ar pairs)", () => {
  it.each(DEAD)("'%s' is absent from both dictionaries", (key) => {
    expect(key in dicts.en).toBe(false);
    expect(key in dicts.ar).toBe(false);
  });

  it("resendByPhone is live again — LinksPanel names the resend method in words (WorldClass39)", () => {
    // Removed from DEAD because the key returned with a real
    // consumer; pin the consumer so it cannot silently rot back.
    expect("resendByPhone" in dicts.en).toBe(true);
    expect("resendByPhone" in dicts.ar).toBe(true);
    expect(readFileSync("src/components/dashboard/LinksPanel.tsx", "utf8"))
      .toContain("dict.resendByPhone");
  });

  it.each(CONSTRUCTED_KEPT)(
    "'%s' stays — constructed by ai-classify chip mapping",
    (key) => {
      expect(key in dicts.en).toBe(true);
      expect(key in dicts.ar).toBe(true);
    },
  );

  it("every English key still has an Arabic twin (no half-deletion)", () => {
    expect(Object.keys(dicts.ar).sort()).toEqual(
      Object.keys(dicts.en).sort(),
    );
  });
});
