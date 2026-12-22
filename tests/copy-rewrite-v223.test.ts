/**
 * Copy rewrite v2.23 (Engineer 2, frontend/design round step 2):
 * pins the dictionary changes of the P0 + P1 rewrite — removed keys
 * are gone, new keys exist in both languages, the "| VIP" pattern is
 * no longer taught, visionNoKey says the same generic thing in both
 * languages, load failures never surface a raw browser message, and
 * unknown server text never surfaces in English inside the Arabic UI.
 */
import { describe, expect, it } from "vitest";
import { getDict, translateKnownMessage } from "@/lib/i18n";

describe("copy rewrite v2.23", () => {
  const en = getDict("en");
  const ar = getDict("ar");

  it("removed keys are gone (F19-F21, F25)", () => {
    const removed = [
      // F19-F21 cinema/theatre words
      "themeLineCinema",
      "themeCinemaFixed",
      "rowsSuggestion",
      "hallTheatre",
      "theatreLinkNote",
      "hallGala",
      "hallCabaret",
      "hallGarden",
      "hallBanquet",
      // F25 dead keys
      "meat",
      "vegetarian",
      "longTable",
      "partyShortfallWhy",
      "bulkVerdictWhyApart",
      "bulkVerdictWhyTogether",
      "noEvents",
      "hostHome",
      "chooseVenue",
      "newEventStep",
      "yourSeat",
      "queuedOffline",
      "synced",
      "addToCalendar",
      "holdExpired",
      "seatTaken",
      "openGeneralLink",
      "closeGeneralLink",
      "doorPartySize",
      "doorPinWrong",
      "savedToast",
      "hostGateWrong",
      "accountSignInFirst",
      "mapLocked",
      "recoveryCodeTitle",
      "deputyName",
      "deputyRevoked",
      "deputyLinkLabel",
      "visionFromWords",
      "noResends",
      "deadlineSet",
      "upcoming",
      "finished",
      // F6/F13 (removed in the P1 scope)
      "importOneRound",
      "needsNoDeadline",
    ];
    for (const key of removed) {
      expect(key in en, `${key} still in EN dict`).toBe(false);
      expect(key in ar, `${key} still in AR dict`).toBe(false);
    }
  });

  it("new why-lines and options exist in both languages (F7, F8, F26, F27)", () => {
    const added = [
      "loadFailedTitle",
      "loadFailedWhy",
      "loadFailedNext",
      "swapPickFirst",
      "enterDeputyNameFirst",
      "enterAccountDetailsFirst",
      "enterResetDetailsFirst",
      "venueChangePickFirst",
      "dialWorkloadZero",
      "chooseOption",
      "stepperRemoveSeats",
      "stepperAddSeats",
    ];
    for (const key of added) {
      expect(typeof en[key as keyof typeof en]).toBe("string");
      expect(typeof ar[key as keyof typeof ar]).toBe("string");
      expect(en[key as keyof typeof en].length).toBeGreaterThan(0);
      expect(ar[key as keyof typeof ar].length).toBeGreaterThan(0);
    }
    expect(en.chooseOption).toBe("Choose…");
    expect(ar.chooseOption).toBe("اختار…");
  });

  it("the paste hint no longer teaches '| VIP' as a VIP marker (F3)", () => {
    // The hint guides VIP to where it actually happens — seating
    // in the Home room — without sending the host "to the
    // dashboard" they are already inside, and only when seating
    // is on (a seatless occasion has no VIP seats to reserve).
    expect(en.pasteHint).not.toContain("| VIP");
    expect(en.pasteHint).toContain(
      "With seating on, VIP seats are reserved later in the Home room",
    );
    expect(en.pasteHint).not.toContain("from the dashboard");
    expect(en.pasteHint).toContain("Nothing is sent to anyone");
    expect(en.pastePlaceholder).not.toContain("| VIP");
    expect(en.pastePlaceholder).not.toMatch(/[؀-ۿ]/);
    expect(ar.pasteHint).not.toContain("| VIP");
    expect(ar.pastePlaceholder).not.toContain("| VIP");
    expect(ar.pasteHint).toContain("مقاعد كبار الضيوف بتتحجز بعدين من «الرئيسية»");
    expect(ar.pasteHint).toContain("مش بيتبعت حاجة لحد");
  });

  it("visionNoKey says the same generic thing in both languages (F15)", () => {
    for (const text of [en.visionNoKey, ar.visionNoKey]) {
      expect(text).not.toContain("GEMINI");
      expect(text).not.toContain("$");
      expect(text).not.toContain("http");
      expect(text).not.toContain("env");
    }
    // AR is the model: no price, no env-var name.
    expect(ar.visionNoKey).not.toContain("دولار");
  });

  it("the generic fallback never claims nothing was saved (F8)", () => {
    expect(en.errorWhy).not.toContain("Nothing was saved");
    expect(en.errorWhy).toContain("couldn't complete that"); // Task D: "request" is system jargon to a guest
    expect(en.errorNext).toContain("Try again");
  });

  it("unknown server text never surfaces in English inside the AR UI (F34)", () => {
    const unknown = "Something unexpected broke on the server (code 500)";
    expect(translateKnownMessage(unknown, ar)).toBe(ar.error);
    expect(translateKnownMessage(unknown, ar)).not.toMatch(/[A-Za-z]/);
    // In the English UI the same text comes back as-is (it is English).
    expect(translateKnownMessage(unknown, en)).toBe(unknown);
    // Known text still translates.
    expect(
      translateKnownMessage("Name is too long — at most 120 characters", ar),
    ).toBe("الاسم طويل أوي — 120 حرف بالكتير");
  });

  it("the head-table / table-group / clearing refusal reasons translate in Arabic (v2.24 small fixes)", () => {
    // All six validateHallSpec strings the F34 table did not cover
    // rendered as the generic dict.error in Arabic. Each must come
    // back as its specific Arabic reason — no Latin letters, and
    // never the generic fallback.
    const cases: Array<[string, string]> = [
      [
        "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.",
        "الطاولة الرئيسية بتسيب مكان لـ ٢٠ طاولة مدورة بالكتير — قلّل الطاولات المدورة، أو شيل الطاولة الرئيسية.",
      ],
      [
        "A head table holds 8 to 20 seats.",
        "الطاولة الرئيسية بتشيل من ٨ لـ ٢٠ مقعد.",
      ],
      [
        "Table groups must list at least one group.",
        "مجموعات الطاولات لازم يكون فيها مجموعة واحدة على الأقل.",
      ],
      [
        "Each table group must hold 1 to 30 tables.",
        "كل مجموعة طاولات لازم تكون من طاولة لـ ٣٠ طاولة.",
      ],
      [
        "A dance-floor clearing needs a dance floor — turn the dance floor on first.",
        "تفضية النص محتاجة ساحة رقص — شغّل ساحة الرقص الأول.",
      ],
      [
        "The centre clearing fits halls of 9 to 12 round tables — with 8 or fewer the dance floor already fits, and with 13 or more the room is too full to clear.",
        "تفضية النص بتنفع لقاعات من ٩ لـ ١٢ طاولة مدورة — مع ٨ أو أقل ساحة الرقص بتنفع من غير تفضية، ومع ١٣ أو أكتر القاعة مليانة أوي على التفضية.",
      ],
    ];
    for (const [english, arabic] of cases) {
      const translated = translateKnownMessage(english, ar);
      expect(translated).toBe(arabic);
      expect(translated).not.toBe(ar.error);
      expect(translated).not.toMatch(/[A-Za-z]/);
      // In the English UI the same string comes back as-is.
      expect(translateKnownMessage(english, en)).toBe(english);
    }
  });

  it("check-in is 'تسجيل الحضور' in Arabic, sign-in stays 'تسجيل الدخول' (F4)", () => {
    expect(ar.checkIn).toBe("تسجيل الحضور");
    expect(ar.accountSignIn).toBe("تسجيل الدخول");
  });

  it("Pending is the clearer Arabic, the link is a رابط everywhere (F14)", () => {
    // R13b: "Waiting for a reply" wrapped mid-phrase in the
    // 2-column stat grid at 390px (~194px vs ~141px of content
    // width), so the EN label is the shorter "Awaiting reply"
    // (~135px, one line). The AR label is unchanged.
    expect(en.pending).toBe("Awaiting reply");
    for (const key of [
      "recoveryCodeWhy",
      "recoveryCodeWrong",
      "deputySecretWhy",
      "resendTitle",
      "resendWhy",
      "resendNoMatch",
    ] as const) {
      expect(ar[key]).toContain("رابط");
      expect(ar[key]).not.toContain("لينك");
    }
  });

  it("the password minimum the panel teaches is the server's 12 (F7)", () => {
    // The server requires 12 (host-accounts.ts createAccount +
    // resetPasswordWithCode); the panel used to say 8, so a 9-char
    // password enabled the button and then failed on the server.
    expect(en.accountPasswordPlaceholder).toBe("At least 12 characters");
    expect(ar.accountPasswordPlaceholder).toBe("١٢ حرفاً على الأقل");
    expect(en.enterAccountDetailsFirst).toContain("12 characters");
    expect(en.enterResetDetailsFirst).toContain("12 characters");
    expect(ar.enterAccountDetailsFirst).toContain("١٢");
    expect(ar.enterResetDetailsFirst).toContain("١٢");
  });

  it("the Arabic register is Egyptian throughout the sampled strings (F5)", () => {
    expect(ar.almostThere).toBe("قرّبنا نخلّص");
    expect(ar.checkInButton).toBe("تسجيل الحضور");
    expect(ar.waitingApprovalWhy).not.toContain("سيتم");
    expect(ar.waitingApprovalWhy).toContain("لسه");
  });
});
