/**
 * Bilingual UI — English (primary) + Arabic, full RTL.
 *
 * BEST PRACTICE (researched): set `lang` and `dir` on <html> server-side
 * from the active locale (never in a useEffect — that paints LTR then
 * flips), and write spacing/position with Tailwind LOGICAL utilities
 * (ms-/me-/ps-/pe-/text-start), never physical ones (ml-/pl-/text-left).
 * Flex/grid rows flip automatically with dir. Numbers, codes and the QR
 * stay LTR (wrapped in dir="ltr" spans where they sit in Arabic text).
 */

import type { Dict } from "../i18n-core";

export const ar: Dict = {
  brand: "دعوة المقعد",
  // v1.5 (P1-4): العنوان في الرئيسية هو الوضعية المتفق عليها، حرفياً —
  // "الدعوة التي تُجلسك."
  tagline: "الدعوة التي تُجلسك.",
  taglineSub:
    "كل ضيف بيختار مقعده في ثوانٍ. والمضيف بيشوف القاعة وهي بتمتلئ مباشرة. فعالية واحدة، سعر واحد.",
  // عدد الضيوف على بطاقات الرئيسية (v1.5 P1-7) — العربية لها صيغ جمع
  // مختلفة حسب العدد: واحد، اثنان، ٣–١٠، ١١ فأكثر.
  guestCountZero: "0 ضيوف",
  guestCountOne: "ضيف واحد",
  guestCountTwo: "ضيفان",
  guestCountFew: "{count} ضيوف",
  guestCountMany: "{count} ضيفاً",
  events: "الفعاليات",
  newEvent: "فعالية جديدة",
  // Home guidance (v2.2): a first-time host must see what to do first.
  homeGuideTitle: "إزاي بيشتغل",
  homeGuideIntro:
    "ابعت لكل ضيف دعوة جميلة. بيختار مقعده في ثوانٍ. وتتابع القاعة وهي بتمتلئ مباشرة.",
  // Step 7 (integration round, F P1): the guest journey as 4
  // frames — invitation → hall → confirm → entry card.
  homeJourneyInvite: "الدعوة",
  homeJourneyHall: "القاعة",
  homeJourneyConfirm: "التأكيد",
  homeJourneyCard: "بطاقة الدخول",
  exploreDemo: "جرّب العرض كمضيف",
  createEvent: "اعمل الفعالية",
  eventName: "اسم الفعالية",
  eventDate: "التاريخ والوقت",
  continue: "كمّل",
  venueNote: "الدعوة وخريطة المقاعد هياخدوا شكل المكان ده.",
  venuePhotoHint:
    "اختياري — صورة واحدة لمكانك، عشان الضيوف يعرفوا المكان قبل ما يوصلوا. بتظهر في دعوتهم.",
  addVenuePhoto: "ضيف صورة للمكان (اختياري)",
  // v1.5 (P2-1): كانت "لوحة المتابعة الحيّة" — والعنوان يضيف "· مباشر"
  // فتتكرر كلمة "حيّ". الكلمة الآن في مكان واحد.
  dashboard: "لوحة التحكم",
  hallFillingUp: "القاعة بتمتلئ",
  // الخطوة ٨ (F P2، D7 — الخيار ١، العناوين حسب الحالة).
  nightHeadlineEveryone: "الكل جوه",
  nightHeadlineArriving: "الضيوف بيوصلوا",
  nightBeginsIn: "الليلة بتبدأ بعد {days} يوم",
  nightBeginsTomorrow: "الليلة بتبدأ بكرة",
  nightBeginsTonight: "الليلة بتبدأ النهاردة",
  // v2.4 (item 2): عند عدم تسجيل دخول أحد، جملة "القاعة تمتلئ" كذب —
  // اللوحة تقول ذلك بوضوح بدلاً منها.
  noCheckInsYet: "لسه محدش سجّل حضوره",
  live: "مباشر",
  invited: "مدعو",
  confirmed: "أكّد",
  declined: "اعتذر",
  pending: "بانتظار الرد",
  attendance: "نسبة الحضور",
  hallMap: "خريطة القاعة",
  free: "متاح",
  booked: "محجوز",
  vipReserved: "محجوز لكبار الضيوف",
  // Living Demo (D-LD2): the sample label + the two alive touches.
  // {count} / {taken} are rendered from live data, never hardcoded.
  sampleGuest: "ضيف تجريبي",
  demoSampleCountsNote:
    "منهم {count} ضيف تجريبي عشان تشوف القاعة وهي بتتملي — الديمو بيتجدد كل يوم.",
  demoHallLegend: "الدهبي فاضي · النبيتي محجوز — {taken} محجوزين لحد دلوقتي.",
  stillWaiting: "لسه مستنيين",
  // v1.5 (P1-5): "ما زلنا بانتظار" تعرض أول ٢٠ فقط — نقول ذلك، ونترك
  // للمضيف رؤية الجميع.
  showingOf: "عرض {shown} من {total}",
  showAll: "عرض الكل",
  showLess: "عرض أقل",
  remind: "ذكّر",
  reminded: "اتسجّل التذكير",
  guests: "الضيوف",
  importGuests: "استيراد الضيوف",
  pasteList: "الصق قائمة الضيوف",
  pasteHint: "ضيف في كل سطر: الاسم، وعدد مقاعد اختياري، ومجموعة اختيارية بعد |. مثال: سارة — 2 | العائلة. المجموعة مجرد اسم — ومقاعد كبار الضيوف بتتحجز من اللوحة",
  uploadExcel: "ارفع ملف جدول بيانات",
  parse: "مراجعة القائمة",
  reviewTitle: "راجع قبل الحفظ",
  saveGuests: "حفظ الضيوف",
  name: "الاسم",
  partySize: "المقاعد",
  group: "المجموعة",
  groupLabel: "المجموعة",
  warning: "يحتاج مراجعة",
  invitationLinks: "روابط الدعوة",
  privatePerGuest: "رابط خاص لكل ضيف",
  generalLink: "رابط عام واحد",
  generalLinkOpen: "الرابط العام مفتوح",
  generalLinkClosed: "الرابط العام مغلق",
  generalLinkClosedTitle: "رابط الدعوة ده اتقفل",
  generalLinkClosedWhy:
    "المضيف حوّل الفعالية لدعوات خاصة، أو قفل الرابط العام.",
  generalLinkClosedNext: "اطلب من المضيف رابط دعوتك الشخصي.",
  waitingApprovalTitle: "أنت على القائمة",
  waitingApprovalWhy:
    "لسه المضيف موافقش على دعوتك.",
  waitingApprovalNext:
    "خلّي الصفحة دي مفتوحة؛ هتتحدث لما يتوافق عليك. أو اطلب من المضيف يوافق عليك.",
  copyLink: "انسخ الرابط",
  copyCode: "انسخ الرمز",
  copied: "اتنسخ",
  seatCap: "أقصى عدد مقاعد للرابط العام",
  approve: "موافقة",
  remove: "شيل",
  fromGeneralLink: "من الرابط العام",
  vip: "كبار الضيوف",
  assignSeat: "حجز مقعد",
  vipWhat:
    "كبار الضيوف — انت بتحجز مقعدهم بنفسك. رابطهم بيعرض المقعد المحجوز بس وبيطلب منهم يأكدوا ويختاروا الوجبة.",
  vipPickGuest: "اختار ضيف عشان تحجز له مقعد",
  vipTapSeat:
    "وبعدين اضغط على مقعد ذهبي متاح في الخريطة اللي فوق — وهيظهر محجوز في دعوتهم.",
  getSuggestions: "هات الاقتراحات",
  swapSeats: "بدّل المقاعد",
  swapSeatsHint: "اختار ضيفين ليهم مقاعد خلاص، وبعدين بدّل بينهم.",
  swapFirstGuest: "اختار الضيف الأول للتبديل",
  swapSecondGuest: "اختار الضيف التاني للتبديل",
  suggestions: "اقتراحات الجلوس",
  apply: "طبّق",
  noSuggestions: "مفيش اقتراحات دلوقتي.",
  checkIn: "تسجيل الحضور",
  doorCheckIn: "تسجيل الحضور عند الباب",
  doorCheckInWhat:
    "يوم الفعالية، الضيوف بيورّوا بطاقة الرمز من دعوتهم عند الباب — وانت بتمسحها بتليفونك عشان تدخّلهم.",
  // M7-FIX (D2): نسخة قائمة الأسماء — مفيش بطاقة رمز في الوضع ده،
  // فالمقدمة لازم تقول إن الضيف بيقول اسمه والباب بيلاقيه في القائمة.
  doorCheckInWhatNameList:
    "يوم الفعالية، الضيوف بيقولوا اسمهم عند الباب — وانت بتلاقيهم في القائمة عشان تدخّلهم.",
  checkInStep1: "الضيف بيورّي بطاقة الرمز عند الباب",
  checkInStep2: "امسحها هنا، أو اكتب كود الدخول",
  checkInStep3: "هتشوف اسمه وطاولته — الأخضر يعني إنه دخل",
  // M7-FIX (D2): خطوات قائمة الأسماء — الخطوتان ١ و٢ حسب وضع الباب،
  // والخطوة ٣ حسب وجود مقاعد (فعالية من غير قاعة ملهاش طاولة).
  checkInStep1NameList: "الضيف بيقول اسمه عند الباب",
  checkInStep2NameList: "دوّر على اسمه في القائمة — أو اكتب كود الدخول",
  checkInStep3NoTable: "هتشوف اسمه — الأخضر يعني إنه دخل",
  // الخطوة ٨ (F P11): قائمة الخطوات ١-٢-٣ بقت سطر واحد تحت الكاميرا.
  checkInHowTo: "وجّه الكاميرا على رمز الـQR، أو اكتب الكود تحت.",
  checkInHowToNameList:
    "وجّه الكاميرا على رمز الـQR، أو اكتب الكود تحت — أو دوّر على الضيف باسمه عند الباب.",
  scanCamera: "امسح بالكاميرا",
  scanOrType: "امسح الرمز أو اكتب كود الدخول",
  entryCode: "كود الدخول",
  checkInButton: "تسجيل الحضور",
  alreadyEntered: "دخل قبل كده",
  enteredAt: "وقت الدخول",
  welcomeBack: "أهلاً",
  unknownCode: "كود دخول غير معروف",
  pendingSync: "مستني المزامنة",
  syncNow: "زامن دلوقتي",
  welcome: "أهلاً",
  cordiallyInvited: "يسعدنا دعوتك",
  chooseYourSeat: "اختار مقعدك",
  cantMakeIt: "مش هقدر آجي؟",
  pickYourSeat: "اختار مقعدك",
  // v1.5 (P1-6): عنوان "المكان الحقيقي" أُزيل — الخريطة تعرض مصغّرة
  // صورة المكان عند وجودها، ولا شيء عند عدم وجودها.
  confirmYourSeat: "أكّد مقعدك",
  almostThere: "قرّبنا نخلّص",
  heldForYou: "محجوز لك",
  chooseYourMeal: "اختار وجبتك",
  anythingWeShouldKnow: "في حاجة لازم نعرفها؟ — مثلاً حساسية",
  confirmBooking: "أكّد الحجز",
  changeSeat: "غيّر المقعد",
  youAreIn: "تم تأكيد حضورك",
  seeYouThere: "نراك هناك",
  showAtDoor: "ورّي البطاقة دي عند الباب",
  table: "طاولة",
  seat: "مقعد",
  row: "صف",
  stage: "المسرح",
  danceFloor: "حلبة الرقص",
  entrance: "المدخل",
  // أسماء مميزات القاعة — المناطق المتقطعة على خريطة المقاعد
  // (مزاد الجالا، شاشة وساحة عرض الكاباريه، أشجار وممرات ومنطقة
  // مغطاة في الحديقة). الخريطة بتحوّلها لحروف كبيرة بـ CSS، فالقيم
  // بتفضل كلمات عادية. شوف featureLabel() تحت.
  featureAuction: "مزاد",
  featureScreen: "شاشة",
  featurePerformanceFloor: "ساحة العرض",
  featureTrees: "أشجار",
  featurePath: "ممر",
  featureCoveredArea: "منطقة مغطاة",
  declinedTitle: "سنفتقدك",
  declinedBody: "شكراً إنك قلت لنا. مقعدك اتحرر.",
  undoDecline: "في الحقيقة، أنا جاي",
  registerName: "اسمك من فضلك",
  registerHint: "اسمك هيظهر للمضيف لما تحجز.",
  registerButton: "كمّل لدعوتك",
  eventFull: "الفعالية دي اتملت.",
  backToDashboard: "ارجع للوحة",
  viewGuests: "الضيوف والروابط",
  settings: "الإعدادات",
  mealOptions: "خيارات الوجبات",
  mealNumber: "الوجبة {n}",
  linkMode: "نوع الرابط",
  yourReservedSeat: "مقعدك محجوز",
  confirmMealOnly: "أكّد بس واختار وجبتك.",
  loading: "بيحمّل…",
  dashboardLoading: "بنحمّل سهرتك…",
  error: "حصلت مشكلة. حاول تاني.",
  thePlace: "المكان",
  seatTakenTitle: "المقعد ده اتحجز دلوقتي",
  seatTakenWhy: "ضيف تاني أكّده قبلك بلحظات.",
  seatTakenNext: "اختار مقعد ذهبي تاني — دعوتك لسه مفتوحة.",
  holdExpiredTitle: "مدة حجزك المؤقت خلصت",
  holdExpiredWhy:
    "المقعد بيتحجز ٥ دقايق، وبعدها بيرجع للقاعة عشان ضيوف تانيين يقدروا يختاروه.",
  holdExpiredNext: "اختار مقعدك تاني — الموضوع بياخد ثواني بس.",
  partyLimitTitle: "ده أكتر من عدد المقاعد اللي دعوتك بتغطيها",
  partyLimitWhy: "دعوتك بتغطي عدد محدد من المقاعد.",
  partyLimitNext: "اختار مقاعد أقل، أو اطلب من المضيف دعوة أكبر.",
  // v2.4 (item 1): ضيف معه دعوة لعدد من المقاعد يحجزها كلها قبل
  // التأكيد — والخريطة تعرض العدّ الجاري ليعرف أين وصل.
  seatsHeldProgress: "حجزت {held} من {total} مقاعد",
  seatsHeldMore: "اضغط على مقعد ذهبي تاني عشان تحجز {remaining}",
  seatsHeldDone: "تم حجز كل المقاعد — أكّد بالأسفل",
  invalidLinkTitle: "رابط الدعوة ده مش شغال",
  invalidLinkWhy: "ممكن يكون الرابط مكتوب غلط أو المضيف لغاه أو صلاحيته خلصت.",
  invalidLinkNext: "اطلب من المضيف يبعت لك رابط جديد.",
  // v2.4 (item 5): ضيف يفتح رابط فعالية حذفها المضيف يجب أن يسمع ذلك
  // بوضوح — لا "حدث خطأ ما".
  eventDeletedTitle: "المضيف مسح الفعالية دي",
  eventDeletedWhy: "المضيف مسح فعالية «{name}». دعوتك مبقتش شغالة.",
  rateLimitedTitle: "محاولات كتير — استنى لحظة",
  rateLimitedWhy: "بنبطّأ المحاولات المتكررة عشان الحجز يفضل عادل.",
  rateLimitedNext: "استنى ثواني وحاول تاني.",
  badFileTitle: "مقدرناش نقرأ الملف ده",
  badFileWhy:
    "ممكن يكون نوعه غلط أو بايظ. بنقبل ملفات جداول البيانات (.xlsx، .xls، .csv) لحد 5 ميغابايت.",
  badFileNext: "راجع الملف وحاول تاني، أو الصق القائمة كنص بدل كده.",
  offlineTitle: "انت مش متصل",
  offlineWhy:
    "تسجيل الحضور اتحفظ على الجهاز ده وهيتزامن لما الإنترنت يرجع.",
  offlineNext: "كمّل تسجيل الضيوف — مفيش حاجة هتضيع.",
  unknownCodeTitle: "مفيش ضيف بالكود ده",
  unknownCodeWhy:
    "ممكن الكود يكون مكتوب غلط، أو الضيف مش في قائمة الفعالية دي.",
  unknownCodeNext: "راجع الكود على بطاقة الضيف وحاول تاني.",
  errorTitle: "حصلت مشكلة",
  errorWhy: "مقدرناش نكمّل الطلب ده.",
  errorNext: "حاول تاني — ولو اتكررت، حدّث الصفحة.",
  // فشل التحميل (v2.23): صفحة متحملتش مش معناها "مفيش حاجة اتحفظت" —
  // مكنش فيه حاجة بتتحفظ أصلاً. السبب هو اللي المنتج شايفه (الخادم
  // مش قادرين نوصله).
  loadFailedTitle: "الصفحة دي متحملتش",
  loadFailedWhy: "مقدرناش نوصل للخادم — ممكن الاتصال يكون وقع.",
  loadFailedNext: "حدّث الصفحة وحاول تاني.",
  // v2.5 — محجوز مؤقتاً مقابل مؤكد، النقص، ضيوف أُزيلوا، الرقم السري
  // للباب، أكواد غير صحيحة، أخطاء الكاميرا، CSV، تغيير القاعة، تأكيد الحفظ.
  // v2.8 Wave 2 — door tool.
  doorTitle: "الباب",
  // R13c (Step 9 polish): doorProgress is GONE — see en.ts. The
  // percentage is its own headline unit (doorProgressPct) with the
  // counts as the caption (doorProgressCount).
  doorProgressCount: "وصل {arrived} من {expected}",
  doorProgressPct: "{pct}٪",
  doorStillOutsideCount: "لسه برّه: {count}",
  doorTypeCode: "اكتب كود الدخول",
  doorGo: "تم",
  doorPinGateTitle: "اكتب الرقم السري للباب",
  doorPinGateWhy: "الباب ده محمي برقم سري حدده المضيف.",
  doorPinGateWrong:
    "الرقم غلط — الرقم السري ده حدده المضيف. اطلب الرقم السري من المضيف.",
  doorPinSetMark: "الرقم متعيّن",
  doorIn: "دخل — {time}",
  doorAlreadyIn: "دخل قبل كده — دخل الساعة {time}",
  doorPartyWith: "المجموعة {n} — {name} + {rest}",
  doorMeal: "الوجبة: {meal}",
  // الخطوة ٨ (F P8): لحظة النجاح عند الباب — ترحيب كبير بخط السيريف.
  doorWelcome: "أهلاً، {name}",
  doorUnknownCodeNext: "راجع الكود وحاول تاني، أو دوّر بالاسم تحت.",
  doorSearchLabel: "دوّر بالاسم أو كود الدخول",
  doorSearchPlaceholder: "الاسم أو كود الدخول",
  doorSearchNoResults: "مفيش نتائج — جرّب أول تلات حروف.",
  doorNotComing: "مش جاي — متدخلوش بالكود ده",
  doorStillOutsideHeader: "لسه برّه — {count}",
  doorOfflineWaiting: "مش متصل — {n} عمليات تسجيل مستنية المزامنة",
  doorQueued: "مستنية — هتتزامن لما الإنترنت يرجع",
  doorFinishedTitle: "الفعالية دي خلصت",
  doorFinishedWhy: "الباب اتقفل — العرض ده سجل بس. مينفعش تسجيل حضور بعد كده.",
  doorNoManage: "الباب مبيغيّرش الضيوف أو الروابط أو الإعدادات — اسأل المضيف.",
  doorAskHost: "اسأل المضيف",
  doorSetupTitle: "تجهيز الباب",
  doorSetupStep1: "عيّن الرقم السري للباب",
  doorSetupStep2: "افتح صفحة الباب على تليفون الباب وجرّب مسحة واحدة",
  doorSetupStep3: "قول لفريق الباب الرقم السري",
  doorSetupPinSet: "الرقم السري للباب متعيّن",
  doorSetupPinNotSet: "لسه مفيش رقم سري للباب",
  doorSetupSettingsLink: "عيّن الرقم السري من الإعدادات",
  doorSetupOpenDoor: "افتح صفحة الباب",
  doorArrivedList: "اللي دخلوا — {count}",
  doorGuestDetail: "ضيف",
  seatHeldTitle: "المقعد ده محجوز مؤقتاً دلوقتي",
  seatHeldWhy:
    "ضيف تاني حاجزه مؤقتاً — بيتحرر لو مأكدش خلال 5 دقايق.",
  seatHeldNext: "اختار مقعد ذهبي تاني، أو استنى لحظة وحاول تاني.",
  partyShortfallTitle: "حجزت {held} من {party} مقاعد",
  partyShortfallNext:
    "اختار المقاعد الناقصة من الخريطة، أو اختار عدد القادمين تحت.",
  comingCountLabel: "كم عدد القادمين منكم؟",
  comingCountHint: "أقل من عدد دعوتك — المضيف هيشوف النقص.",
  hostQuestionsTitle: "بعض الأسئلة من المضيف",
  declineConfirmTitle: "متأكد إنك مش هتحضر؟",
  declineConfirmBody:
    "مقعدك هيتحرر لضيف تاني. رابطك هيفضل شغال لو غيّرت رأيك.",
  declineConfirmYes: "أيوه، مش هحضر",
  declineConfirmNo: "احتفظ بدعوتي",
  guestRemovedTitle: "الدعوة دي اتشالت",
  guestRemovedWhy: "المضيف شال {guest} من «{event}».",
  invalidHostLinkTitle: "رابط المضيف ده مش شغال",
  invalidHostLinkWhy:
    "ممكن يكون الرابط مكتوب غلط، أو اتبدّل — اطلب الرابط الحالي من اللي عمل الفعالية.",
  seatStateHeld: "محجوز مؤقتاً",
  checkinsStarted: "بدأ تسجيل الحضور",
  invalidCodeTitle: "الكود ده مش شكله صح",
  invalidCodeWhy:
    "أكواد الدخول شكلها زي QW-XXXX-XX — حرفين، وبعدين أربع حروف، وبعدين حرفين.",
  invalidCodeNext: "راجع الكود على بطاقة الضيف واكتبه تاني.",
  noCameraTitle: "مفيش كاميرا",
  noCameraWhy: "الجهاز ده مفيهوش كاميرا — اكتب كود الدخول بدل كده.",
  cameraDeniedTitle: "الكاميرا مقفولة",
  cameraDeniedWhy:
    "المتصفح منع الوصول للكاميرا — اسمح بيه من إعدادات المتصفح، أو اكتب كود الدخول بدل كده.",
  cameraErrorTitle: "الكاميرا مشتغلتش",
  cameraErrorWhy: "الكاميرا مشتغلتش، والسبب مش واضح — اكتب كود الدخول بدل كده.",
  entryCodePlaceholder: "QW-XXXX-XX",
  doorPinLabel: "الرقم السري للباب",
  doorPinHint:
    "اختياري — لما يتعيّن، صفحة الباب بتطلب الرقم ده قبل تسجيل حضور أي ضيف.",
  doorPinPlaceholder: "4–8 أرقام",
  notConfirmedTitle: "مفيش حجز مؤكد",
  notConfirmedWhy:
    "الضيف ده لسه مأكدش مقعد — الكود بتاعه بيشتغل بس بعد التأكيد.",
  notConfirmedNext: "اطلب من الضيف يأكد من رابط دعوته الأول.",
  csvExport: "نزّل قائمة الضيوف كملف",
  phoneLabel: "الهاتف",
  phonePlaceholder: "رقم واتساب، مثال +20 100 123 4567",
  guestRemovedNotice: "اتشال {name}",
  guestRemovedUndo: "تراجع",
  guestAnswers: "الإجابات",
  guestNote: "ملاحظة",
  removeGuestConfirm: "تشيل {name}؟",
  shortfallsTitle: "مقاعد أقل من الدعوة",
  shortfallLine: "{name} — {booked} من {party} مقاعد (ناقص {missing})",
  cancel: "إلغاء",
  // خيار القائمة الفارغ (v2.23, F26): الشرطة "—" لوحدها مش مفهومة.
  chooseOption: "اختار…",
  timeChangeNotice:
    "الضيوف مش بيتبلغوا لوحدهم لما الوقت يتغيّر — ابعت لهم الوقت الجديد مع رابط الدعوة.",
  nameLimitHint: "لحد 120 حرف.",
  assumedCheck:
    "افترضنا تفاصيل من وصفك — راجعها في النموذج اللي تحت قبل ما تكمّل.",
  venueChangeTitle: "غيّر القاعة",
  venueChangeConfirm: "غيّر القاعة — قد تتحرك المقاعد المحجوزة",
  currentVenue: "الحالية",
  venueChangeWarning:
    "الضيوف اللي حجزوا هيحتفظوا بمقاعدهم لو موجودة في القاعة الجديدة. واللي مقعده يختفي هيرجع يختار مقعد — ورابطه هيقوله كده.",
  venueChangedMoved: "{name} رجع يختار مقعد",
  mapLockedEdit:
    "المقاعد محجوزة خلاص — تقدر تغيّر الخريطة، بس الضيوف اللي حجزوا هيحتفظوا بمقاعدهم لو موجودة في الخريطة الجديدة.",
  mealDeleteWarning:
    "الوجبة دي مختارة من {seats} {seatWord}. حذفها هيشيل الضيوف دول من عدّ الوجبات.",
  mealDeleteConfirm: "احذف على أي حال",
  inviteMessage:
    "{name}، أنت مدعو!\n{event} — {date} في {time}\nاختار مقعدك من هنا: {link}",
  reminderMessage:
    "{name}، تذكير سريع!\n{event} — {date} في {time}\nمقعدك مستنيك: {link}",
  swapSeatOf: "{name} — المقعد {n} من {total} في {table}",
  vipGroupExplain:
    "تعيين كبار الشخصيات بيكون مقعد في كل مرة. لمجموعة من {n}، عيّن {n} {seatWord} — وكل ضيف بيأكد وجبته بنفسه.",
  notFoundTitle: "الصفحة دي مش موجودة",
  notFoundWhy: "ممكن يكون الرابط غلط أو الصفحة اتشالت.",
  notFoundBack: "ارجع للصفحة الرئيسية",
  yourInvitation: "دعوتك",
  seatOne: "مقعد",
  seatMany: "مقاعد",
  checkinOne: "تسجيل حضور",
  checkinMany: "تسجيلات حضور",
  nameRequired: "من فضلك اكتب اسم.",
  nameRequiredWhy: "المضيف محتاج اسم عشان يعرف مين اللي جاي.",
  eventNameRequired: "من فضلك سمّي الفعالية.",
  dateInvalid: "من فضلك اختار تاريخ ووقت صح.",
  dateInvalidWhy: "مقدرناش نقرأ التاريخ — اختاره من التقويم.",
  datePast: "التاريخ ده في الماضي.",
  datePastWhy: "الدعوة محتاجة تاريخ لسه مجاش.",
  fileTooBig: "الملف ده كبير أوي (أكتر من 5 ميغابايت).",
  pasteEmpty: "الصق قائمة الضيوف الأول.",
  pasteEmptyWhy: "ضيف في كل سطر — الاسم، وعدد مقاعد اختياري.",
  pasteEmptyNext: "الصق القائمة في المربع، وبعدين اضغط «مراجعة».",
  skippedRows: "صفوف متحفظتش — محتاجة تصحيح:",
  skippedRowOne: "صف متحفظش — محتاج تصحيح:",
  file: "الملف",
  layoutRound: "طاولات مستديرة",
  layoutCinema: "صفوف سينما",
  shapeRound: "طاولات مستديرة حوالين حلبة رقص — ستايل عشاء",
  shapeCinema: "صفوف سينما تواجه مسرحاً وشاشة رئيسية",
  mainScreen: "الشاشة الرئيسية",
  hostAccess: "وصول المضيف",
  hostAccessWhat:
    "الرابط ده بيفتح اللوحة. أي حد معاه الرابط يقدر يدير الفعالية دي — خلّيه لنفسك. لو ولّدته تاني، الرابط القديم هيقف.",
  hostLink: "رابط المضيف",
  regenerateHostLink: "ولّد رابط مضيف جديد",
  hostLinkRegenerateConfirm: "اضغط تاني — الرابط القديم هيقف",
  hostLinkRegenerated:
    "اتعمل رابط مضيف جديد — الرابط القديم مبقاش شغال. احفظ الرابط الجديد دلوقتي.",
  // Demo reset (Phase 2): the hosted demo event only — never on a real event.
  demoReset: "إعادة تعيين العرض",
  demoResetWhat:
    "بيمسح كل الضيوف والحجوزات وعمليات الدخول في الفعالية التجريبية وبيحرر كل المقاعد — وبعدين بيرجع الـ 12 ضيف التجريبيين، عشان الزوار يشوفوا القاعة وهي بتتملي.",
  demoResetConfirm: "اضغط تاني — كل الضيوف والحجوزات في العرض هيتحذفوا",
  demoResetDone: "العرض اتعاد تعيينه — الـ 12 ضيف التجريبيين رجعوا القاعة تاني.",
  // Demo explore (v2.2): the demo opens without a host link; taking one
  // is optional, and only unlocks the Reset demo button.
  demoExploreNote: "انت بتستكشف العرض — مش محتاج رابط مضيف.",
  demoClaim: "خد رابط مضيف للعرض ده",
  demoClaimWhat:
    "خد رابط مضيف لو عايز واحد محفوظ للفعالية دي — وهو كمان بيفتح زر إعادة تعيين العرض اللي تحت.",
  hostGateTitle: "دي لوحة المضيف",
  hostGateWhy:
    "رابط المضيف بس هو اللي بيفتح الصفحة دي. الصق رابط المضيف أو السر تحت — أو اعمل رابط مضيف لو الفعالية دي لسه ملهاش رابط.",
  // v2.5 (A15): جملة "يُعرض مرة واحدة" حُذفت — رابط المضيف يبقى
  // متاحاً في قسم وصول المضيف داخل اللوحة، فالنص يقول أين يوجد
  // بدلاً من التحذير بأنه سيختفي.
  hostGateWhereFrom:
    "رابط المضيف موجود في اللوحة، في قسم وصول المضيف — اطلبه من اللي عمل الفعالية.",
  hostGatePlaceholder: "الصق رابط المضيف أو السر…",
  hostGateButton: "افتح اللوحة",
  hostGateNoLink: "لسه مفيش رابط مضيف للفعالية دي؟",
  hostGateCreate: "اعمل رابط مضيف",
  hostGateCreated: "رابط المضيف اتعمل — احفظه دلوقتي.",
  // v2.4 (item 3): لوحة النجاح بعد الإنشاء في أعلى الصفحة — وهذه هي
  // الملاحظة داخلها، يستحيل تفويتها.
  hostLinkSaveWarning:
    "احفظ الرابط ده دلوقتي — وهو موجود كمان في قسم وصول المضيف في لوحتك.",
  // حسابات المضيف (الإصدار ٢٫١١، المرحلة ٣). حساب واحد لكل مناسبات
  // المضيف — اختياري، وليس إلزامياً أبداً؛ رابط المضيف يظل يعمل.
  accountTitle: "حسابك",
  accountWhat:
    "حساب واحد لكل مناسباتك — سجّل دخولك مرة واحدة، ومناسباتك هتفضل بتاعتك على أي جهاز. وروابط المضيف هتفضل شغالة كمان.",
  accountEmail: "البريد الإلكتروني",
  accountPassword: "كلمة المرور",
  accountPasswordPlaceholder: "١٢ حرفاً على الأقل",
  accountSignIn: "تسجيل الدخول",
  accountCreate: "اعمل حساب",
  accountSignOut: "تسجيل الخروج",
  accountSignedInAs: "مسجَّل دخولك باسم",
  accountNeedAccount: "لسه معندكش حساب؟ اعمل واحد — بياخد دقيقة.",
  accountHaveAccount: "عندك حساب؟ سجّل دخولك.",
  accountResetCode: "رمز الاستعادة",
  accountResetCodeWhat:
    "احفظ الرمز ده في مكان آمن — دي الطريقة الوحيدة اللي ترجع بيها لو نسيت كلمة المرور. مفيش استعادة بالبريد.",
  accountResetCodeSaved: "رمز الاستعادة اتحفظ — خلّيه في مكان آمن.",
  accountForgot: "نسيت كلمة المرور؟",
  accountReset: "إعادة تعيين كلمة المرور",
  accountResetDone: "كلمة المرور اتغيّرت — سجّل دخولك بكلمة المرور الجديدة.",
  accountClaim: "احفظ المناسبة دي في حسابي",
  accountClaimWhat:
    "المطالبة مش بتغيّر رابط المضيف أبداً — هيفضل شغال. هي بس بتربط المناسبة دي بحسابك، عشان تفتحها بتسجيل الدخول.",
  accountClaimed: "المناسبة دي محفوظة في حسابك.",
  accountClaimedByOther: "المناسبة دي بتاعة حساب تاني.",
  accountClaimedByOtherNext:
    "لو دي مناسبتك، سجّل دخولك بالحساب اللي طالب بيها — أو استخدم رابط المضيف.",
  accountSessions: "الأجهزة المسجَّل دخولها",
  accountRevoke: "سجّل خروج هذا الجهاز",
  accountCurrentDevice: "الجهاز ده",
  accountLastSeen: "آخر استخدام",
  accountNewResetCode: "خد رمز استعادة جديد",
  accountNewResetCodeWhat: "الرمز القديم هيقف فوراً.",
  accountSaveToAccount: "احفظ المناسبة دي في حسابي",
  accountSaveToAccountWhat:
    "سجّل دخولك، والمناسبة هتتربط بحسابك جنب رابط المضيف.",
  accountWrong: "البريد الإلكتروني أو كلمة المرور غلط — راجعهم وحاول تاني.",
  accountWrongWhy: "البريد الإلكتروني أو كلمة المرور مش مطابقين للحساب.",
  accountExists: "في حساب بالبريد الإلكتروني ده — سجّل دخولك بدل كده.",
  accountExistsWhy: "البريد الإلكتروني ده متسجّل قبل كده.",
  accountClaimedByOtherWhy: "حساب تاني طالب بالمناسبة دي قبلك.",
  accountWrongResetWhy: "الرمز مش مطابق للرمز المحفوظ للحساب ده.",
  accountClaimNeedsProof: "المطالبة محتاجة رابط المضيف أو رمز الاستعادة بتاع المناسبة دي.",
  accountWrongReset: "رمز الاستعادة ده غلط.",
  accountWrongResetNext: "راجع الرمز اللي حفظته لما عملت الحساب، وحاول تاني.",
  csrfTitle: "مقدرناش نتأكد من التغيير ده",
  csrfWhy: "الصفحة مقدرتش تثبت إن التغيير ده جاي منك.",
  csrfNext: "حدّث الصفحة وحاول تاني.",
  privateLinksWhat:
    "كل ضيف له رابط خاص بيه — انسخه وابعته على واتساب.",
  generalLinkWhat:
    "رابط واحد أي حد يقدر يفتحه — الضيوف بيكتبوا أسماءهم الأول، وبعدين بتوافق عليهم.",
  generalLinkOpens: "فتحات الرابط العام: {n}",
  generalLinkOpensWhat:
    "العدّ ده للمتصفحات مش للناس — نفس المتصفح لو فتح الرابط تاني مش بيتحسب تاني. هو بيوضّح الرابط بينتشر ولا لأ، مش عدد الضيوف اللي فتحوه.",
  sendWhatsApp: "واتساب",
  manageGuests: "إدارة الضيوف",
  remindWhat:
    "التذكير بيفتح واتساب برسالة جاهزة — بتختار الضيف وبتبعتها بنفسك. مفيش حاجة بتتبعت لوحدها.",
  remindOpened: "التذكير جاهز",
  pickMealFirst: "اختار وجبة عشان تكمّل.",
  enterNameFirst: "اكتب اسمك عشان تكمّل.",
  enterCodeFirst: "اكتب كود الدخول للمتابعة.",
  enterHostLinkFirst: "الصق رابط المضيف للمتابعة.",
  // سطور توضيح الأزرار المعطلة (v2.23, F7): الزر اللي مش شغال لازم
  // يقول ليه، جنب الزر نفسه.
  swapPickFirst: "اختار ضيفين ليهم مقاعد الأول.",
  enterDeputyNameFirst: "اكتب اسم النائب عشان تكمّل.",
  enterAccountDetailsFirst:
    "اكتب بريدك الإلكتروني وكلمة مرور ١٢ حرفاً على الأقل عشان تكمّل.",
  enterResetDetailsFirst:
    "اكتب بريدك الإلكتروني وكود الاستعادة وكلمة مرور جديدة ١٢ حرفاً على الأقل عشان تكمّل.",
  // لنموذج الإعدادات (المهندس ١ يوصّله): زر تغيير القاعة معطّل
  // طول ما نفس القاعة مختارة.
  venueChangePickFirst: "اختار قاعة مختلفة عشان تغيّرها.",
  stopCamera: "وقّف الكاميرا",
  backToInvitation: "ارجع للدعوة",
  waitingLive: "مستني الموافقة — الصفحة دي بتتحدث لوحدها.",
  linesSkipped: "أسطر هتتخطى",
  lineSkippedOne: "سطر هيتخطى",
  eventSettings: "إعدادات الفعالية",
  // الخطوة ٨ (F P6): فواصل مجموعات الإعدادات التلاتة.
  settingsGroupEvening: "المساء",
  settingsGroupDoor: "الباب",
  settingsGroupAfter: "بعد الليلة",
  settingsSaved: "الإعدادات اتحفظت",
  inviteText: "نص الدعوة",
  inviteTextHint: "بيظهر في دعوة الضيف، تحت اسمه.",
  mealNameAr: "الاسم بالعربية (اختياري)",
  addMeal: "ضيف وجبة",
  customQuestions: "أسئلة إضافية",
  customQuestionsHint: "بتتسأل لما الضيف يأكد — مثلاً حساسية الطعام.",
  addQuestion: "ضيف سؤال",
  questionPlaceholder: "مثلاً: أي حساسية طعام؟",
  eventTheme: "السمة",
  themeHint: "الدعوة وخريطة المقاعد بيتبعوا الشكل ده.",
  themeVenueDefault: "سمة المكان نفسه",
  saveSettings: "احفظ الإعدادات",
  // Delete event (v2.2): host-only, two-tap confirm, cannot be undone.
  deleteEvent: "احذف الفعالية دي",
  deleteEventWhat:
    "بيمسح الفعالية وضيوفها وحجوزاتها وعمليات الدخول. مينفعش التراجع عن ده.",
  deleteEventConfirm: "اضغط تاني — الفعالية وكل اللي فيها هيتمسح",
  themeMode: "السمة",
  themeLight: "فاتح",
  themeDark: "داكن",
  themeSystem: "النظام",
  pickerStepShape: "الخطوة ١ — الشكل",
  pickerStepTheme: "الخطوة ٢ — الشكل النهائي",
  chooseTheme: "اختار الشكل النهائي",
  backToShape: "ارجع للشكل",
  themeLineGrand: "عاجي دافئ وخشب — الشكل الكلاسيكي للعشاء",
  themeLineBlackGold: "أسود وذهبي — شكل الحفل الرسمي",
  themeLineGarden: "أخضر منعش — شكل الأمسية الخارجية",
  mapHint: "اضغط على مقعد ذهبي لحجزه — الذهبي متاح، والعنابي محجوز.",
  createNeedsDetails: "سمّي الفعالية واختار التاريخ عشان تكمّل.",
  allReplied: "الكل ردّ — مفيش حاجة تتابعها.",
  // v1.5 (P1-2): عند ٠ ضيوف "ردّ الجميع" كذبة — الحالة الفارغة تقول
  // ما ينقص بدلاً من ذلك.
  noGuestsWaiting: "لسه مفيش ضيوف — استورد قائمتك عشان تشوف مين لسه مردّش.",
  noGuestsYet: "لسه مفيش ضيوف — استورد قائمتك من فوق وهتظهر روابطهم هنا.",
  noGuestsLinks: "لسه مفيش ضيوف — ضيفهم من صفحة الضيوف وهتظهر روابطهم هنا.",
  noUnseated: "الكل ليهم مقاعد.",
  // v1.5 (P1-2): عند ٠ ضيوف "الجميع لديهم مقاعد" كذبة — نفس القاعدة
  // مثل noGuestsWaiting أعلاه.
  noGuestsSeats: "لسه مفيش ضيوف — ضيف الضيوف الأول.",
  noSeated: "لسه محدش ليه مقعد — المقاعد هتظهر هنا بعد ما الضيوف يحجزوا.",
  suggestionsWhat: "بنملا الطاولات قبل ما نفتح طاولة جديدة، وبنخلّي المجموعات مع بعض.",
  mealRequired: "لازم وجبة واحدة على الأقل — الضيف بيختار واحدة لما يأكد.",
  mealMax: "لحد ٦ خيارات وجبات.",
  questionMax: "لحد ٤ أسئلة إضافية.",
  // نقاء اللغة (v1.3.1): كل نص يظهر للمستخدم يعيش هنا، بلغة الواجهة —
  // لا شيء مكتوب مباشرة في المكوّنات، ولا شيء ينتجه الخادم أو المحلّل
  // بالإنجليزية يُعرض كما هو.
  pastePlaceholder: "عمر حسن\nعائلة ليلى (4)\nسارة — 2 | العائلة\nأحمد ٣",
  mealNameEn: "الاسم بالإنجليزية",
  // v2.28 (لغة الوجبات): اسم الوجبة الإنجليزي لازم يكون إنجليزي —
  // العربي المكتوب هنا بيظهر في الدعوة الإنجليزية.
  mealNameEnScript:
    "الاسم بالإنجليزية لازم يتكتب بحروف إنجليزية — الحروف العربية بتظهر في الدعوة الإنجليزية.",
  mealNameArScript:
    "الاسم بالعربية لازم يتكتب بحروف عربية — الحروف الإنجليزية بتظهر في الدعوة العربية.",
  // الخطوة 4: رسائل حفظ الملف من السيرفر — كل واحدة ليها ترجمة
  // عشان الواجهة العربية متعرضش الإنجليزي الأصلي.
  mealOptionNeedsName: "كل وجبة لازم يكون ليها اسم.",
  mealOptionTooLong: "اسم الوجبة طويل أوي — 40 حرف بالكتير.",
  mealOptionEnScript:
    "اسم الوجبة بالإنجليزي لازم يتكتب بحروف إنجليزي — الحروف العربي بتظهر في الدعوة الإنجليزي.",
  mealOptionArTooLong: "اسم الوجبة بالعربي طويل أوي — 40 حرف بالكتير.",
  mealOptionArScript:
    "اسم الوجبة بالعربي لازم يتكتب بحروف عربي — الحروف الإنجليزي بتظهر في الدعوة العربي.",
  mealOptionsTooMany: "خيارات الوجبات كتير أوي — 8 بالكتير.",
  switchLanguage: "غيّر اللغة",
  dismiss: "إغلاق",
  arrived: "وصل",
  waitingApproval: "مستني الموافقة",
  addToCalendarGoogle: "ضيف للتقويم — جوجل",
  addToCalendarFile: "ضيف للتقويم — .ics",
  metaDescription:
    "دعوة سينمائية كل ضيف بيختار فيها مقعده في ثوانٍ، والمضيف بيشوف القاعة وهي بتمتلئ مباشرة.",
  warnNoName: "مقدرناش نقرأ اسم من السطر ده.",
  warnOnlyNumber: "السطر ده رقم بس — مفيش اسم.",
  warnShortName: "الاسم شكله قصير أوي — راجعه.",
  warnPartyZero: "عدد المقاعد 0 ملهوش معنى — اتحسب كمقعد واحد.",
  warnPartyCap: "عدد المقاعد فوق 20 — اتحدد بـ 20 مقعد.",
  warnDuplicateName:
    "الاسم ده بيظهر أكتر من مرة — اتأكد إنه مش نفس الضيف مرتين.",
  skippedNameReason:
    "الاسم فاضي أو مش مقروء بعد ما شلنا التنسيق — صحّحه في شاشة المراجعة.",
  guestNameTooLong: "الاسم طويل أوي — 120 حرف بالكتير",
  photoNoUpload: "مفيش صورة اترفعت. اختار صورة JPG أو PNG أو WebP.",
  photoNotPhoto: "الملف ده مش صورة. اختار صورة JPG أو PNG أو WebP.",
  photoTooBig: "الصورة دي أكبر من 5 ميغابايت. اختار صورة أصغر.",
  photoTooBigServer: "الصورة دي كبيرة أوي (أكتر من 2 ميغابايت). اختار صورة أصغر.",
  photoProcessFailed: "مقدرناش نعالج الصورة دي.",
  // v1.4 — event state, duplicate, two-tap VIP, scoped check-in.
  duplicateEvent: "تكرار الفعالية",
  duplicateTitle: "كرّر الفعالية دي",
  duplicateWhat:
    "نسخة جديدة بتبدأ من إعدادات الفعالية دي — المكان، والسمة، والوجبات، ونص الدعوة، والأسئلة، ونوع الرابط، والحد الأقصى للمقاعد. لسه مفيش أي حجز.",
  duplicateCopies: "بيتنسخ من الفعالية دي",
  duplicateNewName: "اسم الفعالية الجديدة",
  duplicateNewNamePlaceholder: "مثال: العشاء السنوي ٢٠٢٨",
  duplicateNewDate: "التاريخ والوقت الجديد",
  duplicateDateWhy: "اختار تاريخ جديد — التاريخ القديم مش بيتنسخ أبداً.",
  duplicateGuests: "هات قائمة الضيوف كمان",
  duplicateGuestsWhat:
    "الأسماء بس — لسه محدش محجوز، والكل هياخد رابط دعوة جديد.",
  duplicateNoGuests: "مفيش ضيوف في الفعالية دي.",
  duplicateCreated:
    "النسخة اتعملت — احفظ رابط المضيف دلوقتي.",
  inviteTextPlaceholder: "مثال: مش قادرين نستنى نحتفل معاكم!",
  noCap: "بلا حد",
  vipSelectedSeat: "المقعد المختار",
  vipConfirmAssign: "احجز المقعد ده",
  vipCancelSelection: "إلغاء",
  vipConfirmWhat: "مفيش حاجة هتتحجز لحد ما تأكد.",
  checkinScoped: "تسجيل حضور ضيوف الفعالية دي بس.",
  // قاعة مخصصة (v2.3): المضيف يوصف المكان، والموقع يرسم الخريطة،
  // والمضيف يراجعها ويصحّح الحاجات الصغيرة.
  customVenueCard: "قاعتي الخاصة",
  customVenueLine: "اوصف مكانك — هنرسم الخريطة",
  customVenueTitle: "اوصف مكانك",
  customVenuePhotoLabel: "صورة المكان — الضيوف هيشوفوها في الدعوة",
  customVenueDescLabel: "اوصف الطاولات والكراسي",
  customVenueDescPlaceholder:
    "مثال: ١٠ ترابيزات مدورة كل واحدة ١٠ كراسي، ترابيزتين للضيوف المهمين قدام، وساحة رقص في النص",
  drawMyHall: "ارسم قاعتي",
  youSaid: "قلت:",
  checkMapTitle: "راجع الخريطة",
  understoodTitle: "اللي فهمناه",
  assumed: "افتراضي",
  understood: "مفهوم",
  notUsedPart: "ما استخدمناش الجزء ده:",
  couldNotRead: "مقدرناش نفهم الوصف — املى الأرقام دي",
  looksRight: "الخريطة مظبوطة — كمّل",
  // سطور توضيح لزرار "الخريطة مظبوطة" وهو مقفول (v2.23): الزرار
  // بيتقفل لما القاعة بالوصف ده متترسمش، أو قبل ما يبقى فيه خريطة
  // أصلاً — ولازم يقول أنهو سبب، جنب الزرار.
  looksRightFixFirst: "ظبّط تفاصيل القاعة اللي فوق عشان تكمّل.",
  looksRightDrawFirst: "ارسم القاعة الأول عشان تكمّل.",
  adjustMap: "ظبّط الخريطة",
  stageFixed: "المسرح هيفضل في الآخر في النسخة دي.",
  guestCountNote: "عدد الضيوف اللي قلته {count} — والخريطة دي فيها {seats} مقعد.",
  capacitySeats: "{seats} مقعد",
  capacitySeatOne: "مقعد واحد",
  capacityTables: "{tables} طاولة",
  capacityTableOne: "طاولة واحدة",
  seatsPerRound: "عدد الكراسي في الطاولة المدورة",
  seatsPerLong: "عدد الكراسي في الطاولة الطويلة",
  vipTablesLabel: "طاولات كبار الضيوف",
  longTablesLabel: "طاولات طويلة",
  customVenueName: "سمّي قاعتك",
  customVenueNamePlaceholder: "مثال: قاعة الأزهر",
  customVenueNameDefault: "قاعتي — {seatCount}",
  // v2.4 (item 4): القاعات المخصصة مخفية من الاختيار — ومفاتيح
  // "القاعات المحفوظة" ذهبت مع القسم.
  venueDescTooLong: "الوصف ده طويل أوي — ٥٠٠ حرف بالكتير.",
  customDrawFailed: "مقدرناش نرسم القاعة دي",
  customDrawFailedWhy:
    "راجع الأرقام — ممكن القاعة تكون أكبر من النسخة دي، أو الطاولات الطويلة مش نافعة جنب المدورة.",
  customDrawFailedNext: "غيّر الأرقام اللي تحت وارسم تاني.",
  // v2.5 (A1): أسباب رفض مولّد القاعة — نفس نصوص validateHallSpec،
  // عشان شاشة الإنشاء تعرض السبب مش الرسالة العامة.
  hallRoundRange: "الطاولات المدورة لازم تكون بين ٠ و {max}.",
  hallRoundSeats: "الطاولة المدورة بتشيل من ٦ لـ ١٢ مقعد.",
  hallLongRange: "الطاولات الطويلة لازم تكون من ٠ لـ {max}.",
  hallLongSeats: "الطاولة الطويلة بتشيل من ٨ لـ ٢٠ مقعد.",
  hallVipRange: "طاولات كبار الضيوف لازم تكون بين ٠ و ٤.",
  hallDanceFloorBool: "ساحة الرقص لازم تكون شغالة أو مطفية.",
  hallNeedsTable: "القاعة محتاجة طاولة واحدة على الأقل.",
  hallVipMore: "طاولات كبار الضيوف أكتر من الطاولات المدورة.",
  hallTooManySeats:
    "النسخة دي بترسم لحد {max} مقعد — القاعة دي فيها {total}. قلّل الطاولات أو المقاعد في كل طاولة.",
  hallLongNoFit17:
    "الطاولات الطويلة مش نافعة جنب ١٧ طاولة مدورة أو أكتر — الأعمدة الخمسة مالية القاعة. استخدم ١٦ طاولة مدورة أو أقل، أو شيل الطاولات الطويلة.",
  hallLongOneOnly:
    "طاولة طويلة واحدة بس تنفع جنب ٩ لـ ١٦ طاولة مدورة — بتتحط تحت في آخر القاعة. استخدم ٨ طاولات مدورة أو أقل لو عايز طاولات طويلة أكتر، أو خلّي واحدة بس.",
  hallLongTooTall:
    "الطاولات الطويلة دي أطول من إن اتنين يتكوموا على جنب واحد — قلّل المقاعد في كل طاولة طويلة (١٨ أو أقل ينفع اتنين على كل جنب)، أو قلّل الطاولات الطويلة.",
  // v2.28: أسباب الرفض الجديدة — شوف النسخة الإنجليزية فوق.
  hallLongTooTallFourRows:
    "الطاولات الطويلة دي أطول من إنها تقف أربع صفوف — استخدم ٨ مقاعد في كل طاولة طويلة (أربع صفوف من طاولات ١٠ مقاعد مش نافعة)، أو قلّل الطاولات الطويلة.",
  hallLongTooTallThree:
    "الطاولات الطويلة دي أطول من إن تلاتة أو أكتر يتكوموا على جنب واحد — قلّل المقاعد في كل طاولة طويلة، أو قلّل الطاولات الطويلة.",
  hallSquareRange: "الطاولات المربعة لازم تكون بين ٠ و {max}.",
  hallSquareSeats: "الطاولة المربعة بتشيل من ٤ لـ ٨ مقاعد.",
  hallOvalRange: "الطاولات البيضاوية لازم تكون بين ٠ و {max}.",
  hallOvalSeats: "الطاولة البيضاوية بتشيل من ٦ لـ ١٠ مقاعد.",
  hallOvalBreathe:
    "الطاولات البيضاوية محتاجة مكان تتنفس فيه — مع البيضاوي، ١٥ طاولة بالكتير (٣ أعمدة). قلّل الطاولات، أو شيل البيضاوي.",
  hallLongSeatsEven: "الطاولة الطويلة بتشيل من ٨ لـ ٢٠ مقعد، وعدد زوجي.",
  // v2.28: سبب حد المقاعد لكل طاولة + البادئتين اللي شايلين سبب — شوف النسخة الإنجليزية فوق.
  tableSeatsRange: "طاولة {label} لازم تشيل من {min} لـ {max} مقعد.",
  hallCannotDraw: "مقدرناش نرسم القاعة دي — {reason}",
  hallDoesNotFit: "القاعة دي مش مكفية — {reason}",
  longTableEvenSeats:
    "الطاولة الطويلة {label} لازم يكون عدد مقاعدها زوجي — المقاعد بتمشي على الجنبين.",
  // v2.24 (small fixes): نفس أسباب الرفض الستة — شوف النسخة
  // الإنجليزي فوق.
  hallHeadMax:
    "الطاولة الرئيسية بتسيب مكان لـ ٢٠ طاولة مدورة بالكتير — قلّل الطاولات المدورة، أو شيل الطاولة الرئيسية.",
  hallHeadSeats: "الطاولة الرئيسية بتشيل من ٨ لـ ٢٠ مقعد.",
  hallGroupEmpty: "مجموعات الطاولات لازم يكون فيها مجموعة واحدة على الأقل.",
  hallGroupCount: "كل مجموعة طاولات لازم تكون من طاولة لـ ٣٠ طاولة.",
  hallClearingNeedsFloor:
    "تفضية النص محتاجة ساحة رقص — شغّل ساحة الرقص الأول.",
  hallClearingRange:
    "تفضية النص بتنفع لقاعات من ٩ لـ ١٢ طاولة مدورة — مع ٨ أو أقل ساحة الرقص بتنفع من غير تفضية، ومع ١٣ أو أكتر القاعة مليانة أوي على التفضية.",
  tableRound: "طاولة {label} · مدورة",
  tableLong: "طاولة {label} · طويلة",
  tableSquare: "طاولة {label} · مربعة",
  tableOval: "طاولة {label} · بيضاوية",
  moveUp: "حرّك لفوق",
  moveDown: "حرّك لتحت",
  moveLeft: "حرّك للشمال",
  moveRight: "حرّك لليمين",
  rowFront: "الصف الأول",
  rowMiddle: "الصف اللي في النص",
  rowBack: "الصف الأخير",
  editorDelete: "شيل الطاولة",
  editorDeleteConfirm: "تشيل {label}؟",
  editorAddTable: "ضيف طاولة",
  editorNoRoom: "مفيش مكان لطاولة تانية في القاعة دي",
  editorReset: "رجّع اللي وصفته",
  done: "تمام",
  editorMoveBlocked: "الحركة دي هتحط الطاولة فوق طاولة تانية — جرّب مكان تاني.",
  editorMoveBlockedWhy: "ده هيحط {label} فوق {other}.",
  editorMove: "حرّك",
  // تسميات أزرار عدّ المقاعد لقارئ الشاشة (v2.23, F27): "−"/"+" لوحدهم
  // مش بيوصفوا حاجة.
  stepperRemoveSeats: "شيل مقعدين",
  stepperAddSeats: "ضيف مقعدين",
  editorMinTable: "القاعة لازم يكون فيها طاولة واحدة على الأقل.",
  editorSeatLimitsRound: "الطاولة المدورة بتشيل من ٦ لـ ١٢ كرسي.",
  editorSeatLimitsLong: "الطاولة الطويلة بتشيل من ٨ لـ ٢٠ كرسي.",
  editorSeatLimitsSquare: "الطاولة المربعة بتشيل من ٤ لـ ٨ كراسي.",
  editorSeatLimitsOval: "الطاولة البيضاوية بتشيل من ٦ لـ ١٠ كراسي.",
  // v2.28: نصوص المحرر نفسه — اتنقلت من EDITOR_STRINGS لقاموس واحد.
  editorStepperRemoveSeat: "شيل مقعد",
  editorStepperAddSeat: "ضيف مقعد",
  editorDragHint: "اسحب الطاولة عشان تنقلها — أو استخدم الأسهم اللي تحت.",
  editorShapeLabel: "شكل الطاولة",
  editorShapeRound: "مدورة",
  editorShapeLong: "طويلة",
  editorShapeSquare: "مربعة",
  editorShapeOval: "بيضاوية",
  editorFormSquareTables: "طاولات مربعة",
  editorFormSeatsPerSquare: "مقاعد الطاولة المربعة",
  editorFormOvalTables: "طاولات بيضاوية",
  editorFormSeatsPerOval: "مقاعد الطاولة البيضاوية",
  editMap: "غيّر الخريطة",
  noDanceFloorNote: "مفيش مكان لحلبة رقص مع العدد ده من الطاولات.",
  stepDescribe: "الخطوة ٢ أ — اوصف مكانك",
  stepReview: "الخطوة ٢ ب — راجع الخريطة",
  // v2.6 — استرجاع المضيف + النائب، التجميد، الفصل، الوصول، إعادة الإرسال، الرؤية، أنواع القاعات.
  // v2.8 Wave 2 — seating rules.
  rulesTitle: "قواعد الجلوس",
  rulesWhat: "مين لازم يقعد مع مين، ومين لازم يبعد عن مين — محرك الجلوس بيلتزم بالقواعد دي في كل خطوة جلوس.",
  rulesCount: "{count} قواعد — {hard} ملزمة، {soft} تفضيلية",
  rulesCountOne: "قاعدة واحدة — {hard} ملزمة، {soft} تفضيلية",
  rulesEmpty: "لسه مفيش قواعد جلوس — ضيف واحدة من تحت.",
  rulesHard: "ملزمة",
  rulesSoft: "تفضيلية",
  rulesChipTogether: "مع بعض",
  rulesChipNear: "قريبين",
  rulesChipApart: "بعيد عن بعض",
  rulesChipVip: "كبار الضيوف قريب من المسرح",
  rulesRuleTogether: "{a} و {b} لازم يقعدوا مع بعض",
  rulesRuleNear: "{a} و {b} يفضّلوا يقعدوا قريبين من بعض",
  rulesRuleApart: "{a} و {b} لازم يبعدوا عن بعض",
  rulesRuleVip: "{a} بيقعد قريب من المسرح",
  rulesRemove: "شيل",
  rulesRemoveConfirm: "اضغط تاني عشان تشيلها",
  rulesRemoved: "القاعدة اتشالت.",
  rulesAddTitle: "ضيف قاعدة",
  rulesTypeLabel: "نوع القاعدة",
  rulesExplainTogether: "الضيوف دول بيقعدوا على نفس الطاولة دايماً.",
  rulesExplainNear: "نفس الطاولة لو أمكن، أو طاولة جنبها.",
  rulesExplainApart: "الضيوف دول مبيقعدوش على نفس الطاولة أبداً.",
  rulesExplainVip: "الضيف ده بيقعد على طاولة قريبة من المسرح.",
  rulesPickGuests: "اختار الضيوف",
  rulesSearchGuests: "دوّر على ضيف بالاسم",
  rulesPickOne: "اختار ضيف واحد للقاعدة دي.",
  rulesPickTwo: "اختار ضيفين على الأقل للقاعدة دي.",
  rulesPartyOf: "مجموعة من {n}",
  rulesAdd: "ضيف القاعدة",
  rulesAdded: "القاعدة اتضافت.",
  rulesAddedMany: "اتضافت {count} قواعد — بيربطوا الضيوف اللي اخترتهم ببعض.",
  rulesTooBig: "الضيوف دول {count} مينفعش يقعدوا على طاولة واحدة — أكبر طاولة بتشيل {max}. قسّمهم، أو استخدم «يفضّلوا قريبين» بدل كده.",
  rulesConflict: "ده بيتعارض مع «{existing}» — شيل القاعدة دي الأول، أو غيّر القاعدة دي.",
  rulesOverlapWarning: "دي ممكن تكون صعبة تتحقق — {a} بيقعد مع {c}، و{c} لازم يبعد عن {b}.",
  rulesDuplicate: "القاعدة دي موجودة أصلاً.",
  rulesLoadFailed: "مقدرناش نحمّل قواعد الجلوس — اتأكد من الاتصال وحاول تاني.",
  rulesAddFailed: "مقدرناش نضيف القاعدة دي — راجعها وحاول تاني.",
  rulesRemoveFailed: "مقدرناش نشيل القاعدة دي — حاول تاني.",
  rulesApplyToNew: "القواعد بتتطبق على الجلوس الجديد. الضيوف اللي ليهم مقعد خلاص هيفضلوا مكانهم.",
  rulesSeatedAgainst: "{count} ضيوف قاعدين خلاص ضد قاعدة — شوف التحذيرات اللي تحت.",
  rulesCannot: "مش ممكن تتحقق",
  rulesChange: "غيّر القاعدة",
  rulesMoveGuest: "انقل ضيف",
  rulesWarnTogether: "{a} و {b} لازم يقعدوا مع بعض، بس قاعدين في {tableA} و {tableB}.",
  rulesWarnApart: "{a} و {b} مينفعش يقعدوا على نفس الطاولة، بس الاتنين قاعدين في {table}.",
  rulesWarnNear: "{a} و {b} كانوا يفضّلوا يقعدوا قريبين من بعض، بس قاعدين في {tableA} و {tableB}.",
  rulesWarnVip: "{a} المفروض يقعد قريب من المسرح، بس قاعد في {table}.",
  rulesWarnGeneric: "القاعدة دي مش ممكن تتحقق دلوقتي.",
  bulkVerdictFits: "مناسبة للقواعد",
  bulkVerdictSoft: "بتكسر قاعدة تفضيلية ({reason})",
  bulkVerdictBlockedApart: "مقفولة — لازم يبعدوا عن بعض",
  bulkVerdictBlockedTogether: "مقفولة — لازم يقعدوا مع بعض",
  bulkVerdictWhyNear: "{a} بيفضّل يقعد قريب من {b}، اللي قاعد في {table}.",
  bulkVerdictWhyVip: "{a} المفروض يقعد قريب من المسرح.",
  bulkSoftConfirm: "دي بتكسر قاعدة تفضيلية: {reason}. تقعّدهم هنا برضه؟",
  bulkSeatAnyway: "قعّدهم برضه",
  recoveryCodeWhy: "احفظ الكود ده في مكان آمن. لو ضيّعت رابط المضيف، الكود ده بيرجّعك — ومحدش غيرك يقدر يستخدمه.",
  recoveryCodeWrong: "الكود ده مش مطابق للفعالية دي — راجعه وحاول تاني، أو اسأل النائب عن رابط المضيف.",
  deputyTitle: "نائب المضيف",
  deputySecretWhy: "النائب يقدر يشغّل لوحة التحكم بالرابط بتاعه. لو لغيت صلاحيته، مفيش حاجة بتتغير بالنسبة لك.",
  frozenChange: "تغيير المقعد والوجبة اتقفل عند موعد أعداد المكان — اسأل المضيف يغيّرهملك",
  frozenMeal: "اختيار الوجبات اتقفل عند موعد أعداد المكان — اسأل المضيف.",
  keepApartRefusal: "الطاولة دي فيها ضيف لازم متقعدش معاه — اختار طاولة تانية، أو اسأل المضيف",
  accessibleHeld: "المقعد ده محجوز لضيف طلب وصول بدون درجات — اختار مقعد تاني",
  accessEntrance: "قريب من المدخل",
  accessStepFree: "وصول بدون درجات",
  accessRequestLabel: "احتياجات الوصول",
  resendTitle: "ضيّعت الرابط؟",
  resendWhy: "اكتب اسمك وكود الدخول — رابط دعوتك هيظهر هنا. المضيف هيشوف إنك طلبت.",
  resendNoMatch: "مفيش دعوة مطابقة للبيانات دي — راجع الاسم وكود الدخول، أو اسأل المضيف عن الرابط بتاعك.",
  stillOutsideTitle: "لسه برّه",
  // v2.6 frontend (final review round) — 3D hall view, 2D zoom,
  // and the bare-/checkin event picker.
  // v2.8 Wave 2 — ticket + error UI.
  ticketPartyOf: "عدد الضيوف {n}",
  ticketPlusOthers: "{name} + {n}",
  ticketAccessEntrance: "مقعد قريب من المدخل",
  ticketAccessStepFree: "بدون درجات — مقعد قريب من المدخل",
  errKeepApartTitle: "المقعد ده مش متاح ليك",
  errKeepApartWhy: "الطاولة دي محفوظة لضيف تاني.",
  errKeepApartNext: "اختار مقعد ذهبي في طاولة تانية، أو اسأل المضيف.",
  errShortfallTitle: "عدد المقاعد اللي حجزتها أقل من عدد دعوتك",
  errShortfallWhy:
    "دعوتك بتغطي عدد ثابت من المقاعد — احجزهم كلهم، أو قولنا إن عددكم أقل.",
  errDeclinedNext: "رابط دعوتك لسه شغال لو غيّرت رأيك.",
  errNotYourSeatTitle: "المقعد ده مش بتاعك عشان تغيّره",
  errNotYourSeatWhy: "اللي حجز المقعد بس هو اللي يقدر يغيّره.",
  errNotYourSeatNext: "اختار مقعدك من الخريطة، أو اسأل المضيف.",
  errFrozenTitle: "تغيير المقعد والوجبة اتقفل",
  errFrozenNext: "اطلب من المضيف يغيّرهم لك.",
  errAccessibleHeldTitle: "المقعد ده متساب فاضي",
  errAccessibleHeldWhy: "متساب فاضي لضيف طلب وصول بدون درجات.",
  errAccessibleHeldNext: "اختار مقعد ذهبي تاني.",
  errHoldPendingTitle: "اختيار مقعدك مستني موافقة المضيف",
  errHoldPendingWhy: "المضيف بيراجع كل اختيار مقعد قبل ما يتأكد.",
  errHoldPendingNext: "هتشوف بطاقة دخولك هنا لما تتوافق عليها.",
  errWrongPinTitle: "الرقم السري للباب غلط",
  errWrongPinWhy: "الرقم السري ده حطّه المضيف.",
  errWrongPinNext: "اطلب الرقم السري للباب من المضيف.",
  errGeneralClosedTitle: "رابط الدعوة ده اتقفل",
  errGeneralClosedWhy: "المضيف قفل الرابط العام.",
  errGeneralClosedNext: "اطلب من المضيف رابط دعوتك الشخصي.",
  errEventFullWhy: "كل مقاعد الفعالية دي اتاخدت.",
  errEventFullNext: "اسأل المضيف — ممكن يفتح مقاعد زيادة.",
  errEventDeletedWhy: "المضيف مسح الفعالية دي، فدعوتك مبقتش شغالة.",
  errEventDeletedNext: "اسأل المضيف لو فيه دعوة جديدة.",
  errGuestRemovedWhy: "المضيف شال الضيف ده من الفعالية.",
  errGuestRemovedNext: "اطلب من المضيف دعوة جديدة.",
  errNoKeyTitle: "قراءة الصورة مش متاحة",
  errNoKeyWhy: "لسه مفيش مفتاح رؤية متظبط للموقع ده.",
  errNoKeyNext: "اوصف القاعة بالكلام بدل كده.",
  errWrongRecoveryTitle: "كود الاسترجاع ده غلط",
  errWrongRecoveryWhy: "راجع الكود وحاول تاني — الكود ١٢ حرف.",
  errWrongRecoveryNext: "استخدم الكود من قائمة تسليم الفعالية.",
  errForbiddenTitle: "ده محتاج رابط المضيف",
  errForbiddenWhy: "رابط المضيف بس هو اللي بيفتح لوحة التحكم.",
  errForbiddenNext: "افتح لوحة التحكم من رابط المضيف وحاول تاني.",
  errUnauthorizedTitle: "لازم تسجّل دخولك",
  errUnauthorizedWhy: "الصفحة دي محتاجة تكون مسجّل دخولك.",
  errUnauthorizedNext: "سجّل دخولك وحاول تاني.",
  errValidationTitle: "البيانات دي مش مظبوطة",
  errValidationWhy: "حاجة في اللي اتبعت ناقصة أو مش صح.",
  errValidationNext: "راجع البيانات وحاول تاني.",
  errRuleConflictTitle: "قاعدة الجلوس دي بتتعارض مع قاعدة موجودة",
  errRuleConflictWhy: "قاعدتين بيطلبوا حاجتين عكس بعض عن نفس الضيوف.",
  errRuleConflictNext: "شيل أو غيّر القاعدة الموجودة الأول.",
  errRuleNotFoundTitle: "قاعدة الجلوس دي مبقتش موجودة",
  errRuleNotFoundWhy: "ممكن تكون اتشالت خلاص.",
  errRuleNotFoundNext: "حدّث الصفحة عشان تشوف القواعد الحالية.",
  errHoldRequestNotFoundTitle: "طلب المقعد ده مبقاش موجود",
  errHoldRequestNotFoundWhy: "ممكن يكون اتقرر فيه أو اتسحب خلاص.",
  errHoldRequestNotFoundNext: "حدّث الصفحة عشان تشوف الطلبات الحالية.",
  errGuestNotFoundWhy: "الضيف ده مبقاش في قائمة الفعالية دي.",
  view3D: "شوف القاعة ثلاثية الأبعاد",
  backToMap: "ارجع للخريطة",
  backToConfirm: "ارجع للتأكيد",
  findMyTable: "لاقي طاولتي",
  showWholeHall: "اعرض القاعة كلها",
  threeDUnavailable: "العرض ثلاثي الأبعاد مش متاح على الجهاز ده — الخريطة بتشتغل بنفس الطريقة.",
  threeDLoading: "بنحمّل القاعة ثلاثية الأبعاد…",
  threeDLoadFailed: "مقدرناش نحمّل القاعة ثلاثية الأبعاد — الخريطة بتشتغل بنفس الطريقة.",
  checkinPickEvent: "الباب ده لأي فعالية؟",
  checkinPickEventWhy: "اختار الفعالية قبل المسح، عشان مفيش ضيف يتسجّل في ليلة غلط.",
  checkinNoEvents: "مفيش فعاليات جاية — اطلب من المنظم يعمل واحدة.",
  checkinEventsFailed: "مقدرناش نحمّل الفعاليات — اتأكد من الاتصال وحاول تاني.",
  tryAgain: "حاول تاني",
  visionUnavailable: "قراءة الصورة مش متاحة دلوقتي — اوصف القاعة بدل كده.",
  visionNoKey: "قراءة الصورة محتاجة مفتاح من جوجل — اعمله مجاناً من موقع جوجل وحطّه على النشر. لحد ما يتحط، اوصف القاعة بدل كده.",
  visionTimeout: "قراءة الصورة خدت وقت طويل — اختار شكل القاعة بنفسك.",
  numbersDeadline: "موعد أعداد المكان",
  numbersDeadlineWhy: "بعد التاريخ والوقت ده، خيارات الوجبات وتغييرات مقاعد ووجبات الضيوف بتتجمد — والمطبخ بياخد الأعداد النهائية.",
  // v2.6 UI (final review round) — handover, deputy, recovery.
  handoverTitle: "فعاليتك جاهزة — احفظ دول الأول",
  // P1-8 (Wave 5): shown when the signed-in account's claim failed —
  // the event is still theirs through the host link below.
  claimNotSavedWarning:
    "الفعالية اتعملت، بس متحفظتش في حسابك. لسه بتاعتك — استخدم رابط المضيف اللي تحت.",
  handoverStepSaveLink: "احفظ رابط المضيف",
  handoverStepRecovery: "احفظ كود الاسترجاع",
  handoverStepDeputy: "سمّي نائب (اختياري)",
  handoverStepTestGuest: "ابعت لنفسك رابط ضيف تجريبي",
  handoverTestGuestWhat:
    "ضيف نفسك كضيف من صفحة الضيوف — رابطك أسرع طريقة تجرّب بيها كل الخطوات.",
  handoverGoGuests: "روح لصفحة الضيوف",
  deputySet: "النائب اتعيّن — ابعت له الرابط ده",
  deputyNone: "لسه مفيش نائب.",
  deputyRevoke: "إلغاء النائب",
  deputyRevokeConfirm: "اضغط تاني — صلاحية النائب بس اللي هتنتهي",
  deputyNamePlaceholder: "مثال: ليلى، مديرة المكتب",
  deputySave: "سمّي النائب",
  recoveryTitle: "ضيّعت رابط المضيف؟",
  recoveryCodeLabel: "كود الاسترجاع",
  recoveryUse: "استرجع رابط المضيف",
  recoveryNewLink: "رابط مضيف جديد — القديم مبقاش شغال. احفظه دلوقتي.",
  linkReopenable: "رابط تقدر تفتحه تاني",
  secretNotForward: "سر مينفعش تبعته لحد",
  secretNotForwardWhy:
    "الرابط اللي فوق فيه السر. لو بعتّه لحد، أي حد يقدر يدير الفعالية — جدّد الرابط بدل كده.",
  // v2.6 UI — guest seat/meal change + resend.
  changeMySeat: "غيّر مقعدي",
  changeMyMeal: "غيّر وجبتي",
  changeTitle: "غيّر مقعدك",
  changeMealTitle: "غيّر وجبتك",
  changePickNew: "اضغط على مقاعدك الجديدة في الخريطة",
  changeConfirm: "احفظ التغيير",
  changeDone: "اتغيّر — مقعدك الجديد اتحفظ.",
  changeMealDone: "الوجبة اتغيّرت.",
  mealNotOnMenu: "الوجبة دي مش في قائمة فعاليتك — اختار واحدة من الوجبات المعروضة.",
  resendName: "اسمك",
  resendFindLink: "لاقي دعوتي",
  resendYourLink: "رابط دعوتك",
  resendOpenLink: "افتح دعوتي",
  resendByPhone: "أو استخدم تليفونك والفعالية",
  // v2.8 Wave 2 — control dial.
  dialTitle: "الضيوف يختاروا مقاعدهم إزاي؟",
  dialInstant: "فوري",
  dialInstantHelp: "الضيف يختار المقعد ويبقى بتاعه على طول.",
  dialApproval: "بموافقة",
  dialApprovalHelp: "كل اختيار مقعد بيستنى موافقتك.",
  dialWorkload:
    "مع {count} ضيف، توقّع لحد {count} طلب. استخدم الموافقة الجماعية — أو خلّيها فوري واستخدم قواعد الجلوس عشان تفضل متحكّم من غير قائمة انتظار.",
  // مع صفر ضيوف سطر العبء بيبقى سخيف ("توقّع لحد ٠ طلب") — حالة
  // الصفر ليها سطر خاص (v2.23, F12). التوصيل في نموذج الإعدادات
  // (المهندس ١).
  dialWorkloadZero:
    "لسه مفيش ضيوف — لما الضيوف ييجوا، كل اختيار مقعد ممكن يستنى موافقتك هنا.",
  dialExpectation: "هتوافق على الطلبات إمتى؟",
  dialExpectationHint:
    "بتظهر للضيوف اللي مستنيين. سيبها فاضية وهيشوفوا رسالة عامة — مش تاريخ انت محددتوش.",
  dialExpectationPlaceholder: "مثال: خلال يوم",
  dialAutoClean: "وافق تلقائيًا على الاختيارات السليمة",
  dialAutoCleanHelp:
    "بس الاختيارات اللي مش بتكسر أي قاعدة. هتراجع بس الاختيارات اللي بتكسر قاعدة.",
  dialDeadlineRule:
    "عند موعد الأرقام النهائية، الطلبات اللي لسه مستنية بتترفض والمقاعد بتتحرر. الضيف بيتقاله يسأل المضيف.",
  dialSwitchInstantKeep:
    "{count} ضيف أكّدوا مقاعدهم — هتفضل بتاعتهم. الاختيارات الجديدة هتستنى موافقتك.",
  dialSwitchToInstant: "{count} طلب مستني — اختار هيحصلهم إيه.",
  dialDispositionClean: "وافق على السليمة دلوقتي، وارفض الباقي",
  dialDispositionAll: "وافق عليهم كلهم دلوقتي",
  dialDispositionDecline: "ارفضهم كلهم برسالة",
  dialDispositionMessage: "رسالة للضيوف اللي اترفضوا (اختياري)",
  dialDispositionMessagePlaceholder:
    "الطاولة دي محجوزة لمجموعة تانية — اختار مقعد تاني",
  queueTitle: "طلبات المقاعد",
  queueEmpty: "مفيش طلبات مقاعد مستنية.",
  queueApprove: "وافق",
  queueDecline: "ارفض",
  queueDeclineReason: "السبب اللي الضيف هيشوفه (اختياري)",
  queueDeclineReasonPlaceholder: "الطاولة دي محجوزة لمجموعة تانية",
  queueApproveClean: "وافق على كل السليمة ({count})",
  queueApproveAll: "وافق على الكل ({count})",
  queueApproveAllWarn:
    "ده هيوافق على {count} طلب، منهم {soft} بيكسروا قاعدة بسيطة. الطلبات المحظورة هتفضل محظورة.",
  queueApproveSelected: "وافق على المحدد ({count})",
  queueFilterAll: "الكل",
  queueFilterClean: "سليمة",
  queueFilterSoft: "تحذير بسيط",
  queueFilterBlocked: "محظورة",
  queueFilterTable: "طاولة {table}",
  queueFilterTableLabel: "صفّي طلبات المقاعد حسب الطاولة",
  queueRequested: "اتطلب {date}",
  queueFlagSoft: "بيكسر قاعدة بسيطة",
  queueFlagHard: "لازم يبعدوا — محظور",
  queuePartySize: "مجموعة من {count}",
  queueBulkDone: "اتقبل {approved} · اترفض {declined}.",
  queueHardBlockedNote: "الطلبات المحظورة مينفعش يتوافق عليها.",
  waitingTitle: "طلب مقعدك عند المضيف",
  waitingSeat: "طاولة {table} · مقعد {seat}",
  waitingExpectation: "المضيف متوقّع يوافق على الطلبات {expectation}",
  waitingSoon: "المضيف هيوافق على طلبك قريب.",
  waitingHeld: "محجوز ليك لحد ما المضيف يقرر — لحد {deadline}",
  waitingDeclined:
    "المضيف مقدرش يوافق على {seat}. اختار مقعد تاني — دعوتك لسه مفتوحة.",
  waitingBackToMap: "اختار مقعد تاني",
  approvalModeMapLine:
    "اختيارك للمقعد بيروح للمضيف للموافقة — وهتشوفه هنا لما يتوافق عليه.",
  needsSeatRequests: "{count} طلب مقعد مستني",
  needsSeatRequestsOne: "طلب مقعد واحد مستني",
  dialDeadlinePassedGuest:
    "موعد الأرقام النهائية عدّى، فالاختيارات اللي متوافقش عليها اتحررت. اسأل المضيف.",
  // v2.6 UI — accessibility.
  accessChoiceTitle: "محتاج مقعد سهل الوصول ليه؟",
  accessChoiceTitleSeatless: "محتاج وصول بدون درجات للمكان؟",
  accessNone: "لا، أي مقعد يناسبني",
  accessNoneSeatless: "لا، أنا تمام",
  accessStepFreeTables: "طاولات بدون درجات",
  accessRequestsTitle: "طلبات الوصول",
  noAccessRequests: "محدش طلب مقعد سهل الوصول ليه.",
  holdExplainer:
    "المقعد بيتحجز ٥ دقايق وانت بتقرر — وبعدها بيرجع، عشان محدش يعطّل القاعة.",
  // v2.6 UI — pick your hall.
  pickYourHall: "اختار قاعتك",
  linkModeTitle: "الضيوف هيدخلوا إزاي؟",
  linkPrivateGuide:
    "روابط خاصة — أحسن لقائمة معروفة. كل ضيف له رابط خاص بيه.",
  linkGeneralGuide:
    "رابط عام واحد — بس لما القائمة تنتشر جوه الشركة. بتوافق على كل ضيف بنفسك.",
  hostAssignedNote:
    "الافتراضي للوليمة: المضيف هو اللي بيوزّع المقاعد — الضيوف مش بيختاروا بنفسهم.",
  // v2.6 UI — vision.
  visionTitle: "أو خلّي الصورة ترسم القاعة",
  visionHint:
    "اقف عند المدخل، وهات القاعة كلها في صورة واحدة، والترابيزات متظبطة زي ما هتكون ليلة الفعالية.",
  visionReadPhoto: "اقرأ صورتي",
  visionReading: "بنقرأ صورتك…",
  visionConfidenceClear: "باينة بوضوح",
  visionConfidencePartial: "مخفيّة جزئياً — راجع دي",
  visionConfidenceGuessed: "متخمنة من النمط",
  visionFromPhoto: "من صورتك",
  visionCouldNotShow: "اللي الصورة مقدرتش توضحه",
  visionPeople: "الصورة دي فيها ناس — العدّ ممكن يكون مش مظبوط.",
  visionTablesFound: "لقينا {count} طاولات",
  visionCheckTable: "راجع الطاولات المتعلمة تحت — دي محتاجة عينك الأول.",
  // v2.6 UI — bulk seating + print.
  bulkTitle: "وزّع المجموعات دفعة واحدة",
  bulkWhat:
    "اختار مجموعة وطاولة — أو خلّي الاقتراحات تقعّد كل اللي لسه مالهمش مكان، وراجع الخطة قبل ما يتنفذ أي حاجة.",
  bulkGroupLabel: "المجموعة",
  bulkTableLabel: "الطاولة",
  bulkSeatGroup: "قعّد المجموعة دي هنا",
  bulkAutoSeat: "قعّد كل اللي لسه مالهمش مكان",
  bulkReviewPlan: "راجع الخطة",
  bulkApplyGroup: "نفّذ المجموعة دي",
  bulkApplied: "اتقعّدوا.",
  bulkFreeSeats: "{count} مقاعد فاضية",
  printTitle: "اطبع خطة الجلوس",
  printWhat:
    "خطة ورقية للمكان والمطبخ — خريطة القاعة بالأسماء على كل طاولة، وورقة للمطبخ بعدد الوجبات.",
  printButton: "اطبع خطة الجلوس",
  printCatererTitle: "ورقة المطبخ",
  printCovers: "إجمالي الضيوف",
  printMealCounts: "عدد الوجبات",
  printDietary: "ملاحظات وإجابات",
  printNamesPerTable: "الأسماء على كل طاولة",
  // v2.6 UI — needs-you strip.
  needsYouTitle: "محتاجك",
  needsApprovals: "{count} ضيوف مستنيين الموافقة",
  needsApprovalsOne: "ضيف واحد مستني الموافقة",
  needsNonResponders: "{count} ضيوف لسه مردّوش",
  needsNonRespondersOne: "ضيف واحد لسه مردّش",
  needsDeadline: "أعداد الوجبات لازمة {date}",
  needsVipUnseated: "{count} من كبار الضيوف من غير مقعد",
  needsVipUnseatedOne: "ضيف واحد من كبار الضيوف من غير مقعد",
  needsAccess: "{count} طلبات وصول",
  needsAccessOne: "طلب وصول واحد",
  needsNone: "مفيش حاجة محتاجاك دلوقتي.",
  // v2.6 UI — home hero + links panel + import.
  heroTryDemo: "جرّبه بنفسك — احجز مقعد",
  heroDemoWhat:
    "افتح عشاء العرض، وضيف نفسك كضيف، واحجز مقعد — كل الخطوات في أقل من دقيقة.",
  waitingCount: "{count} مستني الموافقة",
  resendsTitle: "ضيوف ضيّعوا رابطهم",
  importSummary: "{total} أسماء، {saved} هيتحفظوا، {skipped} هيتخطوا، {duplicates} مكررين",
  importSummaryAnchor: "راجع الصفوف اللي اتخطت تحت قبل الحفظ.",
  deadlineAffected: "ده بيجمّد التغييرات لـ {names}.",
  stillOutsideCount: "{arrived} من {expected} دخلوا — {outside} لسه برّه",
  stillOutsideEmpty: "الكل دخل.",
  stillOutsideShow: "اعرض مين لسه برّه",
  stillOutsideHide: "اخفي القائمة",
  stillOutsideNoTable: "لسه مالوش مقعد",
  pickEventFirst: "اختار فعالية الأول",
  contradictionFlag:
    "غيّرت رقم في نص الوصف — استخدمنا آخر رقم. راجع الأرقام تحت.",
  unsupportedFlag:
    "حاجة وصفتها مش مرسومة في النسخة دي — راجع الخريطة كويس.",
  // وضع الباب (الجولة الكاملة، المرحلة 2): سطر شاشة التأكيد اللي
  // بيجهّز الضيف للباب، حسب design-door-mode §2. بيتعرض حسب
  // event.doorMode ('qr' | 'name-list')؛ ولو مش موجود أو مش معروف
  // بيتقري 'qr' — الاختيار الآمن.
  confirmDoorQr: "بطاقتك جاهزة — ورّي رمز الـQR عند الباب.",
  confirmDoorNameList: "تمام، انت داخل — بس قول اسمك عند الباب.",
  // L-04: at 60 s the hold text becomes this warning.
  holdOneMinuteLeft: "باقي دقيقة واحدة — أكّد دلوقتي",
  // Vision count clamp (full-team round, Phase 2, feature #1): the
  // review-screen warning when the photo showed more long tables
  // than the hall holds. {dropped} names the dropped tables by
  // position + confidence (model vocabulary, same as the vision
  // notes — English in both languages, as before).
  visionLongCountClamp:
    "صورتك فيها {shown} ترابيزات طويلة — القاعة تشيل {max} بحد أقصى، فاحتفظنا بأوضح {kept}. اللي اتساب: {dropped}. لو قاعتك فعلاً فيها أكتر من {max}، ضيف الباقي من المحرر. راجع دي.",
  // B-INVITE (الجولة الكاملة، المرحلة 2، الاتجاه ب): شريط القصة.
  nightScrollHint: "مرّر للمتابعة",
  storyProgress: "خطوة {n} من 4 في الدعوة",
  // B-PATH (الجولة الكاملة، المرحلة 2، الاتجاه ب): المسار الذهبي.
  nightYourSeat: "مقعدك",
  // قاعدة الموعد النهائي (الجولة الكاملة، المرحلة 2، الميزة 3):
  // اللي بيحصل لطلبات المقاعد اللي لسه مستنية لما موعد الأرقام
  // النهائية يعدّي. الاختيارين بيقولوا نتيجتهم بكلام واضح قبل ما
  // المضيف يختار؛ والافتراضي لسه الرفض التلقائي.
  deadlineDispositionTitle: "لما موعد الأرقام النهائية يعدّي",
  deadlineDispositionWhat:
    "طلبات المقاعد اللي لسه مستنية هتتقرر بالقاعدة دي. دي بتفرق بس في وضع الموافقة — الاختيارات الفورية مش بتستنى أصلاً.",
  deadlineDispositionDecline: "ارفضهم — المطبخ محتاج الأرقام النهائية",
  deadlineDispositionDeclineWhat:
    "كل طلب مستني بيترفض ومقعده بيتحرر. الضيف بيتقاله يسأل المضيف.",
  deadlineDispositionApproveClean: "وافق على السليمة — وارفض الباقي",
  deadlineDispositionApproveCleanWhat:
    "الاختيار المستني اللي مش بيكسر أي قاعدة بيتوافق عليه، فالضيف بيحتفظ بمقعده. والاختيار اللي بيكسر قاعدة لسه بيترفض، مع السبب.",
  deadlineDispositionSave: "احفظ قاعدة الموعد",
  deadlineDispositionSaved: "قاعدة الموعد اتحفظت.",
  deadlineDispositionError: "مقدرناش نحفظ قاعدة الموعد — حاول تاني.",
  // نفس القاعدة في جملة واحدة، لسطر قرص التحكم في الإعدادات
  // (dialDeadlineRule) — عامل الإعدادات يختار الجملة حسب
  // event.deadlineDisposition عشان القرص ميناقضش الاختيار ده.
  deadlineRuleDecline:
    "عند موعد الأرقام النهائية، الطلبات اللي لسه مستنية بتترفض والمقاعد بتتحرر. الضيف بيتقاله يسأل المضيف.",
  deadlineRuleApproveClean:
    "عند موعد الأرقام النهائية، الاختيارات المستنية اللي مش بتكسر أي قاعدة بيتوافق عليها؛ والباقي بيترفض مع السبب.",
  // مكتبة القوالب (الجولة الكاملة، المرحلة 2، ميزة رقم 2، النوع 2):
  // قوالب فعاليات محفوظة — القاعة + الأكل + الإعدادات + القواعد
  // (ولا الضيوف ولا الأسرار ولا التواريخ أبداً). خاصة بس، من غير مشاركة.
  templatesTitle: "قوالب الفعاليات",
  templatesIntro: "ابدأ عشاء السنة الجاية من إعداد محفوظ — القاعة والأكل والقواعد جاهزين.",
  templatesSaveTitle: "احفظ الفعالية دي كقالب",
  templatesSaveHint: "الإعداد بس اللي بيتحفظ — لا الضيوف ولا التواريخ ولا رابط المضيف.",
  templateNameLabel: "اسم القالب",
  templateNamePlaceholder: "العشاء السنوي — العادي",
  templatesSaveButton: "احفظ كقالب",
  templatesSaveName: "احفظ الاسم",
  templatesSaved: "تم حفظ القالب",
  templatesEmpty: "لسه مفيش قوالب — احفظ الفعالية دي كقالب، وتجهيز السنة الجاية هياخد دقايق.",
  templatesUse: "استخدمه لفعالية جديدة",
  templatesRename: "غيّر الاسم",
  templatesDelete: "احذف",
  templatesDeleteConfirm: "تحذف القالب ده؟ الفعاليات اللي اتعملت منه مش هتتأثر.",
  templatesDeleteYes: "احذف القالب",
  templatesCancel: "إلغاء",
  // Phase 3 (M6): the picker/dashboard row for a hall-less template.
  templatesNoHall: "من غير قاعة · من غير مقاعد",
  templatesRulesLeft: "{count} من قواعد الجلوس متنقلتش — كانت بتسمّي ضيوف من الفعالية القديمة.",
  templatesRulesNone: "مفيش قواعد جلوس",
  templatesPickTitle: "ابدأ من قالب",
  templatesPickHint: "اختار إعداد محفوظ — القاعة والأكل والإعدادات هتتملي. الاسم والتاريخ بس اللي جداد.",
  templatesPickSignIn: "سجّل الدخول عشان تستخدم القوالب بتاعتك.",
  templatesPickNone: "لسه مفيش قوالب.",
  templatesApplied: "تم تطبيق القالب — راجع القاعة، وبعدين ضيف ضيوفك.",
  // Step 1 (integration round): the applied banner names the
  // template — the host must see WHICH setup just filled the form.
  templatesAppliedNamed:
    "تم تطبيق القالب «{name}» — راجع القاعة، وبعدين ضيف ضيوفك.",
  // Phase 3 (M6): the same line for a hall-less template — there is
  // no hall to check.
  templatesAppliedNoHall: "تم تطبيق القالب — مفيش قاعة تراجعها، ضيف ضيوفك.",
  templatesAppliedNoHallNamed:
    "تم تطبيق القالب «{name}» — مفيش قاعة تراجعها، ضيف ضيوفك.",
  // Step 1 (integration round): an anonymous ?template= link 404s
  // because the template is private — say so and point at sign-in
  // / the host link instead of a generic error.
  templatesNeedsSignIn:
    "سجّل الدخول عشان تفتح القالب ده — أو افتحه من رابط المضيف بتاع الفعالية.",
  templatesFromEvent: "من الفعالية دي",
  templatesLoadError: "تعذّر تحميل القوالب — حاول تاني.",
  templatesSaveError: "تعذّر حفظ القالب ده.",
  templatesDemoRefusal: "مش ممكن تحفظ قالب من الفعالية التجريبية.",
  templatesDeleteError: "تعذّر حذف القالب ده.",
  // الخطوة 6 (جولة التكامل، E P4–P7): معاينة القالب، وبيانات الصف
  // المشترك، وفلتر القايمة، وتحذير الاسم المكرر.
  templatesSeatingOff: "الجلوس متوقف",
  templatesPreviewTitle: "إيه اللي جواه",
  templatesPreviewHall: "القاعة",
  templatesPreviewSettings: "الإعدادات",
  templatesPreviewLook: "الشكل",
  templatesPreviewDoor: "الباب",
  templatesPreviewLink: "الروابط",
  templatesPreviewPick: "اختيار المقاعد",
  templatesPreviewSeatCap: "أقصى عدد مقاعد",
  templatesPreviewSeatCapNone: "من غير حدّ",
  templatesPreviewGeneralOpen: "الرابط العام",
  templatesPreviewYes: "أيوه",
  templatesPreviewNo: "لأ",
  templatesPreviewAutoApprove: "الموافقة التلقائية على الاختيارات السليمة",
  templatesPreviewApproval: "الضيوف اللي مستنيين بيتقالهم",
  templatesPreviewApprovalNone: "مفيش حاجة متحددة",
  templatesPreviewQuestions: "الأسئلة",
  templatesPreviewQuestionsNone: "مفيش أسئلة",
  templatesPreviewSeating: "الجلوس",
  templatesPreviewSeatingOn: "شغّال — الضيوف بيختاروا مقاعدهم",
  templatesPreviewSeatingOff: "متوقف — الضيوف بيدخلوا من غير ما يختاروا مقعد",
  templatesPreviewSeatingNoHall: "متوقف — مفيش قاعة، فمفيش مقاعد للاختيار",
  templatesPreviewSeatingOffNote:
    "الجلوس متوقف — الخريطة بتوضّح تصميم القاعة؛ الضيوف مش هيختاروا مقاعد.",
  templatesPreviewNoGuests: "مفيش ضيوف ولا تواريخ ولا رابط مضيف معاه.",
  templatesPreviewOwnLook: "بيجيب شكله المحفوظ، مش العلامة بتاعتك دلوقتي.",
  templatesPreviewUse: "استخدم الإعداد ده",
  templatesPreviewClose: "اقفل المعاينة",
  templatesPreviewMeals: "الوجبات",
  templatesPreviewEventType: "النوع",
  templatesFilterPlaceholder: "دوّر في القوالب…",
  templatesDuplicateNameWarn:
    "عندك قالب أصلاً بنفس الاسم «{name}» — حفظ واحد تاني بنفس الاسم عادي، بس هيبقى صعب تفرّق بينهم.",
  templatesMetaFrom: "اتحفظ {date} · من {name}",
  templatesMetaDate: "اتحفظ {date}",
  templatesAppliedSeatingOff:
    "الجلوس متوقف — الضيوف هيدخلوا من غير ما يختاروا مقعد.",
  // الخطوة 5 (جولة التكامل، D3/D4): القوالب الجاهزة الأربعة
  // للقراءة بس اللي أي حد يقدر يبدأ منها، ومسار "ابدأ من العرض".
  templatesStartersTitle: "قوالب جاهزة",
  templatesStartersHint:
    "إعدادات جاهزة أي حد يقدر يبدأ منها — اختار واحدة وخلّيها بتاعتك. الاسم والتاريخ بس اللي جداد.",
  templatesYourTitle: "قوالبك",
  starterAnnualDinnerName: "عشاء سنوي لـ 120 ضيف",
  starterAnnualDinnerDesc: "وجبتان · روابط خاصة · باب برمز QR",
  starterWeddingName: "فرح",
  starterWeddingDesc: "وجبات · رابط عام · باب بقائمة الأسماء",
  starterStandingReceptionName: "حفل استقبال",
  starterStandingReceptionDesc: "دعوة وباب بس · رابط عام · باب بقائمة الأسماء",
  starterConferenceName: "مؤتمر",
  starterConferenceDesc: "من غير وجبات · روابط خاصة · باب برمز QR",
  demoUseSetup: "استخدم الإعداد ده لفعاليتك",
  demoUseSetupWhat:
    "انسخ إعداد عشاء العرض — القاعة والأكل والباب — لفعاليتك. من غير ضيوف معاه.",
  demoSeeFirstTitle: "شوف عشاء جاهز الأول",
  demoSeeFirstWhat:
    "العرض عشاء سنوي كامل لـ 120 ضيف — افتحه وجرّب مقعد، وبعدين ابدأ من الإعداد بتاعه.",
  demoSeeFirstOpen: "شوف العشاء الجاهز",
  // بطاقات الأماكن القابلة للطباعة (الجولة الكاملة، المرحلة 2،
  // الميزة 4): الاسم + الطاولة + المقعد + الوجبة بس — من غير QR
  // ومن غير كود.
  placeCardsTitle: "اطبع بطاقات الأماكن",
  placeCardsWhat:
    "بطاقة لكل ضيف أكّد — الاسم والطاولة والمقعد والوجبة. مفيش كود على البطاقة؛ وبطاقة الدخول على الموبايل هي اللي بتفتح الباب.",
  placeCardsButton: "اطبع بطاقات الأماكن",
  placeCardsCount: "{count} بطاقة",
  placeCardsAllTables: "كل الطاولات",
  placeCardsTableFilter: "الطاولة",
  placeCardsNoMeal: "مفيش وجبة مختارة",
  placeCardsEmpty: "لسه مفيش ضيوف أكّدوا — البطاقات بتظهر لما الضيوف يأكّدوا مقاعدهم.",
  placeCardsMore: "+{count} كمان في الطباعة",
  placeCardsSeat: "مقعد",
  placeCardsSeats: "المقاعد",
  deadlineDispositionSaving: "جارٍ حفظ قاعدة الموعد…",
  // وضع الباب (الجولة الكاملة، المرحلة 2، design-door-mode §1/§7):
  // قاعدة الباب اللي المضيف بيختارها — نفس صياغة التصميم بالظبط،
  // وجملة الخطر على اختيار قائمة الأسماء نفسه.
  doorModeTitle: "عند الباب",
  doorModeHelp: "فريق الباب هيدخّل الضيوف إزاي؟",
  doorModeQr: "رمز QR مطلوب",
  doorModeQrHelp:
    "الضيف يورّي رمز الـQR اللي على بطاقته. الباب بيمسحه أو بيكتب الكود. محدش يدخل غير بكوده هو.",
  doorModeNameList: "قائمة الأسماء فقط",
  doorModeNameListHelp:
    "من غير QR. فريق الباب بيلاقي كل ضيف باسمه ويدخّله. أسهل للضيوف — بس أي حد يعرف اسم ممكن يدّعي إنه هو، فلازم فريق الباب يتأكد من هوية الشخص.",
  doorModeLocked:
    "الباب بدأ يدخّل — تغيير القاعدة في نص الليلة هيلغبط فريق الباب.",
  doorModeReopenNotice:
    "الضيوف اللي معاهم البطاقة لازم يفتحوا اللينك تاني عشان ياخدوا رمز الـQR — ومحدش هيبلّغهم أوتوماتيك.",
  doorModeQrStillWorks:
    "الضيوف اللي معاهم البطاقة يقدروا يستخدموها عادي — الـQR لسه شغال عند الباب.",
  // وضع الباب (الجولة الكاملة، المرحلة 2، design-door-mode §3/§4/§5):
  // شاشة الباب حسب الوضع، ومخرج الضيف اللي معهوش موبايل، وتسجيل
  // الحضور اليدوي بخطوتين، ومسار تأكيد المضيف، ووسوم طريقة الدخول
  // والملخص في لوحة التحكم. "QR" بتفضل لاتيني في العربي (نفس سابقة
  // ".ics" / "WhatsApp").
  doorNoPhone: "الضيف معهوش موبايل؟ دوّر عليه باسمه",
  doorSearchNamePlaceholder: "اكتب اسم الضيف",
  doorGuestListHeader: "قائمة الضيوف — {n} لسه برّه",
  doorScanInstead: "امسح رمز QR بدل كده",
  doorCheckInConfirm: "تدخّل {name}؟",
  doorHostConfirmed: "المضيف أكّد بالتليفون",
  doorHostConfirmedCheckIn: "المضيف أكّد — تدخّل {name}؟",
  doorReadAloud: "انت على {tableseat} — صح؟",
  doorMethodQr: "QR",
  doorMethodCode: "كود",
  doorMethodName: "بالاسم",
  doorMethodHost: "بتأكيد المضيف",
  doorBreakdownQr: "{n} دخلوا بـQR",
  doorBreakdownCode: "{n} بالكود",
  doorBreakdownName: "{n} بالاسم",
  doorBreakdownHost: "{n} بتأكيد المضيف",
  doorFindByName: "دوّر على ضيف باسمه",
  doorNameListBanner:
    "الفعالية دي شغالة بقائمة الأسماء — الضيوف بيقولوا اسمهم عند الباب.",
  ticketCodeIfAsked: "كود الدخول — بس لو الباب طلبه:",
  // وضع الباب (الجولة الكاملة، المرحلة 2، design-door-mode §2):
  // نسخة بطاقة الدخول لفعاليات قائمة الأسماء — من غير QR، والكود
  // سطر هادي بس، وسطر الباب تحت البطاقة.
  ticketTellName: "قول اسمك عند الباب — الترابيزة والكرسي مكتوبين على البطاقة",
  // M7-FIX (D1): نسخة قائمة الأسماء من غير قاعة — مفيش ترابيزة ولا
  // كرسي على البطاقة، فالسطر لازم ميقولش إنهم موجودين.
  ticketTellNameSeatless: "قول اسمك عند الباب — اسمك موجود في القائمة",
  // الخيار ١ للعرض ثلاثي الأبعاد (الجولة الكاملة، المرحلة 2): سطر
  // زر القاعة الرئيسي، وزر "طاولتي" في بطاقة الحجز. عنوان الزر
  // نفسه بيعيد استخدام view3D؛ وإعادة المحاولة بتعيد استخدام tryAgain.
  view3DHeroSub: "اتفرّج على القاعة قبل ما تختار مكانك",
  viewMyTable3D: "شوف طاولتي ثلاثية الأبعاد",
  // F-3 (§2c): سطور سبب الأزرار المعطّلة — الزر بيقول ليه مش شغال دلوقتي.
  resendNeedNameCode: "اكتب اسمك وكود الدخول عشان تلاقي دعوتك.",
  resendNeedNamePhone: "اكتب اسمك ورقم تليفونك عشان تلاقي دعوتك.",
  bulkNeedGroup: "اختار مجموعة الأول.",
  bulkNeedTable: "اختار ترابيزة للمجموعة دي.",
  bulkNeedSeats: "الترابيزة دي مفيهاش مقاعد فاضية كفاية للمجموعة دي.",
  doorSearchNeed: "اكتب اسم أو كود دخول عشان تدوّر.",
  // NIT-3 (§2c): حل حلبة الرقص بضغطة واحدة في شاشة المراجعة.
  danceFloorFixClear: "فضّي الوسط عشان حلبة الرقص تدخل — {count} طاولات",
  danceFloorFixReduce: "استخدم {count} طاولات مستديرة",
  // F-2 (§2c): بطاقات الإحصائيات بتعد أشخاص.
  statUnitPeople: "أشخاص",
  // التحميل الإبداعي (الجولة الكاملة، المرحلة 2، L-01/L-03/L-05/
  // L-06/L-07/L-08/L-09): أفعال الأزرار وهي شغالة — الفعل المحدد،
  // مش "بيحمّل" بس؛ ومراحل قراءة الصورة؛ وسطر البيانات القديمة في
  // لوحة التحكم؛ وحالة فتح الكاميرا.
  pendingSavingSettings: "جارٍ حفظ الإعدادات…",
  pendingChangingVenue: "جارٍ تغيير المكان…",
  pendingUploadingPhoto: "جارٍ رفع الصورة…",
  pendingSavingMap: "جارٍ حفظ الخريطة…",
  pendingDeletingEvent: "جارٍ حذف الفعالية…",
  pendingSigningIn: "جارٍ تسجيل الدخول…",
  pendingRecoveringLink: "جارٍ استرجاع الرابط…",
  pendingCreatingLink: "جارٍ إنشاء الرابط…",
  pendingDuplicating: "جارٍ النسخ…",
  pendingSavingGuests: "جارٍ حفظ الضيوف…",
  pendingConfirmingSeat: "جارٍ تأكيد مقعدك…",
  pendingCheckingIn: "جارٍ تسجيل الحضور…",
  pendingSearchingGuests: "جارٍ البحث…",
  pendingHoldingSeat: "جارٍ حجز مقعدك…",
  pendingRegistering: "بنفتح دعوتك…",
  pendingFindingLink: "بندوّر على دعوتك…",
  pendingSavingName: "جارٍ حفظ الاسم…",
  pendingDeletingTemplate: "جارٍ حذف القالب…",
  pendingSavingChange: "جارٍ حفظ التغيير…",
  pendingNamingDeputy: "جارٍ تسمية النائب…",
  createEventSaving: "جارٍ إنشاء الفعالية…",
  visionPhotoReceived: "تم استلام الصورة ✓",
  visionReadingTables: "بنقرأ الطاولات…",
  visionResultLong: "{longTables} طاولات طويلة · {seats} مقعد — راجعهم تحت",
  visionResultTables: "{tables} طاولات · {seats} مقعد — راجعهم تحت",
  dashboardUpdatedJustNow: "تم التحديث الآن",
  dashboardStale: "البيانات المعروضة من {time}",
  cameraOpening: "بنفتح الكاميرا…",
  // Phase 3 (M2): event-type presets + the no-hall choice. A preset
  // suggests defaults; it never imposes a feature (see
  // EVENT_TYPE_PRESETS in lib/shared/new-event-presets.ts).
  eventTypeTitle: "نوع الفعالية إيه؟",
  eventTypeAnnualDinner: "عشاء سنوي",
  eventTypeAnnualDinnerDesc: "عشاء بمقاعد في قاعة — الضيوف يختاروا مقاعدهم.",
  eventTypeWedding: "فرح",
  eventTypeWeddingDesc: "الضيوف يأكدوا وييجوا — من غير مقاعد ولا باب مشدد.",
  eventTypeStandingReception: "حفل استقبال",
  eventTypeStandingReceptionDesc: "من غير قاعة ولا مقاعد — دعوات وتسجيل حضور بس.",
  eventTypeConference: "مؤتمر",
  eventTypeConferenceDesc: "مقاعد مفتوحة — حضور وتسجيل دخول بس.",
  eventTypeOpenHouse: "يوم مفتوح",
  eventTypeOpenHouseDesc: "اللي ييجي ييجي — دعوات وتسجيل حضور بس.",
  eventTypeCustom: "حاجة تانية",
  eventTypeCustomDesc: "اختار كل الإعدادات بنفسك.",
  // Step 1 (integration round): the preset tap must VISIBLY change
  // the form — a live summary under the preset grid names the setup
  // the tap actually produced (hall, meals, link, door), so a tap
  // never looks dead. It reads the live form state, not the preset's
  // wish: a hand edit that kept a setting shows the kept value.
  eventTypeSummaryHall: "قاعة",
  eventTypeSummaryMeals: "{count} وجبات",
  eventTypeSummaryMealsOne: "وجبة واحدة",
  eventTypeSummaryNoMeals: "من غير وجبات",
  noHall: "من غير قاعة",
  noHallLine: "دعوات وتسجيل حضور بس — من غير خريطة ولا مقاعد.",
  noHallThemeNote: "من غير قاعة — فعاليتك هتظهر بالشكل الافتراضي.",
  confirmAttendance: "أكّد حضورك",
  pendingConfirmingAttendance: "جارٍ تأكيد حضورك…",
  mealNoneHint: "من غير وجبات — الضيوف يأكدوا الحضور بس.",
  // Phase 3 (M5): dashboard + settings, seatless rendering — the
  // attendance card, the VIP reason line, the seating toggle, the
  // caterer-only print, and adding a hall to a no-hall event.
  attendanceArrivedOf: "وصل {arrived} من {total} ضيف",
  vipNeedsSeating:
    "مفيش مقاعد في الحدث ده، فمفيش مقعد محجوز لكبار الضيوف — الضيوف بيأكدوا الحضور بس.",
  seatingTitle: "المقاعد",
  seatingOnWhat: "المقاعد شغالة — الضيوف بيختاروا مقاعدهم على خريطة القاعة.",
  seatingOffWhat:
    "المقاعد مقفولة — الضيوف بيأكدوا الحضور بس (دخول عام في القاعة دي).",
  seatingNoHall: "لسه مفيش قاعة للحدث ده — المقاعد محتاجة قاعة.",
  seatingTurnOff: "اقفل المقاعد",
  seatingTurnOn: "شغّل المقاعد",
  seatingTurnOffConfirm: "اقفل المقاعد؟ الجداول والمقاعد هتتشال.",
  seatingTurnOnConfirm: "شغّل المقاعد؟ الجداول والمقاعد هتتبني تاني من القاعة.",
  seatingOffRefused: "في مقاعد محجوزة ({count}) — شيل مقاعدهم الأول.",
  seatingNeedsHall: "المقاعد محتاجة قاعة — ضيف قاعة الأول.",
  seatingOffRefusedTitle: "مينفعش تقفل المقاعد",
  seatingOffRefusedWhy:
    "في ضيوف عندهم مقاعد محجوزة — شيل مقاعدهم الأول، وبعدين حاول تاني.",
  seatingNeedsHallTitle: "المقاعد محتاجة قاعة",
  seatingNeedsHallWhy: "ضيف قاعة الأول، وبعدين شغّل المقاعد.",
  printCatererButton: "اطبع ورقة المطبخ",
  printCatererWhat:
    "ورقة للمطبخ — عدد الوجبات وإجمالي الضيوف للضيوف اللي أكّدوا.",
  addHallTitle: "ضيف قاعة",
  addHallWhat:
    "اختار قاعة والجداول والمقاعد هتتبني منها. الضيوف اللي أكّدوا قبل كده تأكيدهم زي ما هو، ويقدروا يختاروا مقعد من الرابط بتاعهم.",
  addHallConfirm: "ضيف القاعة دي",
  // Phase 4, O2 — Organizer Home (/home).
  homeTitle: "فعالياتي",
  homeIntro:
    "فعالياتك، الأقرب الأول — افتح لوحة تحكم أي فعالية، أو انسخ فعالية فاتت وابدأ اللي بعدها.",
  homeUpcoming: "اللي جاية",
  homePast: "اللي فاتت",
  homeChipUpcoming: "قادمة",
  homeChipTonight: "الليلة",
  homeChipFinished: "انتهت",
  homeConfirmed: "{count} أكّدوا الحضور",
  homeArrived: "{count} وصلوا",
  homeOpen: "افتح",
  homeNoVenue: "من غير قاعة",
  homeNoEvents: "لسه مفيش فعاليات",
  homeNoEventsWhat: "اعمل أول فعالية — الموضوع بياخد دقايق.",
  homeNoUpcoming: "مفيش حاجة جاية — فعالياتك اللي فاتت تحت.",
  homeSignedOutTitle: "شوف كل فعالياتك في مكان واحد",
  homeSignedOutWhat:
    "سجّل دخول بالحساب اللي عليه فعالياتك. ولو بتدير فعالية من رابط المضيف، افتحها من الرابط واحفظها على حسابك من لوحة التحكم — وهتظهر هنا.",
  // Step 7 (integration round, F P10): one line of ceremony
  // above the signed-out sign-in card, under the product seal.
  homeSignedOutCeremony: "كل أمسياتك، في مكان واحد.",
  // Details Wave 1 (Slice 4): «تسجيل الدخول» كانت بتتقال 3 مرات
  // (العنوان، الزرار، كارت القوالب). الزرار بيحتفظ بالفعل؛
  // العنوان بيرحّب، وزرار القوالب بيقول رايح فين.
  homeSignInHeading: "أهلاً بعودتك",
  homeTemplatesSignInAction: "شوف قوالبي",
  homeResetSavedContinue: "حفظته — ورّيني فعالياتي",
  // Phase 4, O3 — القوالب على صفحة المضيف.
  homeTemplatesTitle: "قوالبي",
  homeTemplatesWhat:
    "ابدأ فعالية جديدة من إعداد محفوظ — القاعة والوجبات والإعدادات هتتملي، وانت لسه اللي بتختار الاسم والتاريخ.",
  // Step 1 (integration round): the anonymous home gets a templates
  // entry too — templates stay private, but the path to them is
  // discoverable: sign in, and the list appears.
  homeTemplatesSignInWhat:
    "سجّل الدخول عشان تشوف الإعدادات اللي حفظتها — وتبدأ فعالية جديدة من واحد منها.",
  // Phase 4, O4 — ملف المنظّم (الهوية + الإعدادات الافتراضية).
  profileTitle: "ملف المنظّم",
  profileWhat:
    "اسم وشعار وإعدادات واحدة لكل فعالياتك. الضيوف بيشوفوها بس في الأماكن اللي انت تختارها.",
  profileEmpty: "لسه مفيش ملف منظّم",
  profileEmptyWhat:
    "ضيف اسمك وشعارك مرة واحدة — كل فعالية بتعملها تقدر تظهرهم، وإعداداتك المعتادة هتتملي لوحدها.",
  profileSetUp: "جهّز ملفك",
  profileEdit: "عدّل الملف",
  profileShowOn: "ظاهر على الدعوات",
  profileShowOff: "مخفي من الدعوات",
  profileNoName: "لسه مفيش اسم",
  profilePageTitle: "ملف المنظّم",
  profilePageWhat:
    "هويتك الثابتة في كل فعالياتك — مين المنظّم، والضيوف يوصلوا لك إزاي، وإعداداتك المعتادة. مفيش حاجة هنا بتبعت أي رسالة؛ دي بس بتملا اللي الضيوف والفعاليات الجديدة بيشوفوه.",
  profileBackHome: "ارجع لفعالياتي",
  profileIdentityTitle: "مين المنظّم",
  profileIdentityWhat:
    "الاسم اللي الضيوف بيشوفوه. اكتب كل لغة لوحدها — الاسم الإنجليزي بيظهر بالإنجليزي، والاسم العربي بيظهر بالعربي.",
  profileDisplayName: "الاسم المعروض (بالإنجليزي)",
  profileDisplayNameAr: "الاسم المعروض (بالعربي)",
  profileOrgName: "المؤسسة (بالإنجليزي)",
  profileOrgNameAr: "المؤسسة (بالعربي)",
  profileFallbackAr:
    "الاسم العربي مش متسجّل — الضيوف بالعربي هيشوفوا الاسم الإنجليزي.",
  profileFallbackEn:
    "الاسم الإنجليزي مش متسجّل — الضيوف بالإنجليزي هيشوفوا الاسم العربي.",
  profileNameTooLong: "الاسم ده طويل أوي — 120 حرف بالكتير.",
  profileNameWrongScriptEn: "الاسم الإنجليزي لازم يكون بحروف إنجليزي.",
  profileNameWrongScriptAr: "الاسم العربي لازم يكون بحروف عربي.",
  profileLogoTitle: "الشعار",
  profileLogoWhat:
    "مربع تقريبًا، 256 بكسل على الأقل في أقصر ضلع. صورة شفافة بصيغة PNG أنسب حاجة. احنا مش بنمدّ الصورة أبدًا — بتتحط جوه مربع، أو بتترفض.",
  profileLogoChoose: "اختار شعار",
  profileLogoRemove: "امسح الشعار",
  profileLogoWrongType: "الملف ده مش صورة. اختار ملف صورة.",
  profileLogoTooBig: "الملف ده أكبر من 5 ميجا. اختار ملف أصغر.",
  profileLogoTooSmall:
    "الشعار ده صغير أوي — 256 بكسل على الأقل في أقصر ضلع، أو هيبقى مش واضح.",
  profileLogoTooWide:
    "الشعار ده عريض أو طويل أوي ومش هيتقرا كعلامة — صورة مربعة تقريبًا أنسب.",
  profileLogoTooLarge: "الشعار ده لسه كبير بعد التصغير. اختار صورة أبسط.",
  profileLogoUnreadable: "الصورة دي مش قادرين نقراها. جرّب ملف تاني.",
  // الخطوة 4: رفض السيرفر لحجم الشعار وصيغته.
  profileLogoTooLargeServer: "الشعار ده كبير أوي — 400,000 حرف بالكتير.",
  profileLogoNotDataUrl: "الشعار لازم يكون رابط بيانات لصورة.",
  profileContactTitle: "الضيوف يوصلوا لك إزاي",
  profileContactWhat: "بيظهر للضيوف بس في الأماكن اللي محتاجينه فيها — ومش بيتبعت بيه أي حاجة.",
  profileContactWhatsapp: "رقم واتساب",
  profileContactEmail: "الإيميل",
  // الخطوة 4: رفض السيرفر لطول بيانات التواصل.
  profileContactTooLong: "بيانات التواصل دي طويلة أوي — 120 حرف بالكتير.",
  profileContactLegacy:
    "جهة اتصال محفوظة قبل كده: {contact} — انقلها فوق في واتساب أو الإيميل.",
  profileColourTitle: "لون البراند",
  profileColourWhat:
    "لون واحد بس. بياخد مكان الدهبي في نفس الأماكن — العناوين والأزرار والتفاصيل — على صفحاتك انت. الشكل الأسود السينمائي زي ما هو.",
  profileColourLabel: "لون التمييز",
  profileColourNone: "من غير لون براند — استخدم الدهبي",
  profileColourContrast: "التباين على الأسود: {ratio} لـ 1",
  profileColourLow: "غامق أوي على الأسود — اختار لون أفتح عشان يفضل واضح.",
  // الخطوة 4: رفض السيرفر لصيغة لون البراند.
  profileColourHex: "لون البراند لازم يتكتب بالشكل ده: #C9A227.",
  profileDefaultsTitle: "الإعدادات الافتراضية للفعاليات",
  profileDefaultsWhat:
    "قيم بداية للفعاليات الجديدة — مش هوية بصرية. كل فعالية لسه تقدر تختار إعداداتها.",
  profileDefaultVenue: "القاعة الافتراضية",
  profileDefaultVenueNone: "من غير قاعة افتراضية",
  // الخطوة 4: رفض السيرفر لما القاعة الافتراضية المحفوظة تبقى مش موجودة.
  profileDefaultHallNotFound:
    "القاعة الافتراضية دي مش موجودة — اختارها من القايمة.",
  profileDefaultMeals: "خيارات الوجبات الافتراضية",
  profileDefaultMealsAdd: "ضيف وجبة",
  profileDefaultMealsClear: "من غير افتراضي — اسألني كل مرة",
  profileDefaultMealsNoneHint: "مفيش افتراضي — الفعاليات الجديدة هتسألك عن الوجبات.",
  profileDefaultMealEn: "الوجبة (بالإنجليزي)",
  profileDefaultMealAr: "الوجبة (بالعربي)",
  profileDefaultMealsMax: "8 وجبات بالكتير.",
  profileDefaultDoor: "وضع الباب الافتراضي",
  profileDefaultDoorNone: "من غير وضع افتراضي",
  profileDoorQr: "رمز QR مطلوب",
  profileDoorNameList: "قايمة أسماء بس",
  profileDefaultLanguage: "اللغة الافتراضية",
  profileDefaultLanguageNone: "من غير لغة افتراضية",
  profileLangEn: "إنجليزي",
  profileLangAr: "عربي",
  profileShowTitle: "إظهار على الدعوات",
  profileShowWhat:
    "لما يكون شغّال، اسم المنظّم بيظهر على الدعوات وكروت الدخول. ولسه تقدر تخفيه لفعالية واحدة بعدين.",
  profileShowLabel: "أظهر اسم المنظّم على الدعوات",
  profilePreviewTitle: "الضيف هيشوف إيه",
  profilePreviewWhat:
    "معاينة لراس الدعوة بالعلامة بتاعتك — قبل الحفظ. بدّل اللغة عشان تشوف الاتنين.",
  profilePreviewHidden:
    "مخفي من الدعوات — شغّل «أظهر على الدعوات» عشان تعاين سطر المنظّم.",
  profilePreviewEvent: "العشاء السنوي",
  profileHostedBy: "باستضافة",
  profileSave: "احفظ الملف",
  profileSaving: "جارٍ حفظ الملف…",
  profileSaved: "الملف اتحفظ.",
  // الخطوة 4: حارس التغييرات غير المحفوظة — الشريط وسؤال المغادرة.
  profileUnsavedChanges: "في تغييرات لسه متتحفظتش — احفظ قبل ما تمشي.",
  profileUnsavedLeave: "تمشي من غير ما تحفظ التغييرات؟",
  profileDiscardChanges: "تجاهل التغييرات",
  // Phase 4, O5 — تخصيص هوية المنظّم لكل فعالية (الإعدادات).
  identityTitle: "هوية المنظّم للفعالية دي",
  identityWhat:
    "اللي الضيوف بيشوفوه عن مين المنظّم — للفعالية دي بس. ملف المنظّم بتاعك هو الافتراضي لكل فعالياتك؛ وأي حاجة تغيّرها هنا بتفضل على الفعالية دي.",
  identityScope:
    "التخصيص بيأثّر على الفعالية دي بس. تغيير ملف المنظّم بعد كده مش هيغيّر الفعالية دي طول ما التخصيص متسجّل.",
  identityLoading: "جارٍ تحميل إعدادات الهوية…",
  identityLoadError: "مقدرناش نحمّل إعدادات الهوية — جرّب تاني.",
  identityNoProfile:
    "لسه مفيش ملف منظّم — جهّزه من صفحتك الرئيسية عشان يبقى الافتراضي، أو حط اسم للفعالية دي تحت.",
  identityUnclaimedTitle: "الفعالية دي لسه مش محفوظة على حساب",
  identityUnclaimedWhat:
    "هوية المنظّم محتاجة فعالية محفوظة على حساب. افتح لوحة التحكم من رابط المضيف واحفظ الفعالية دي على حسابك — وبعدين ارجع هنا.",
  identityUnclaimedOpen: "افتح لوحة التحكم",
  identityDemoTitle: "الديمو مش بيظهر منظّم أبدًا",
  identityDemoWhat: "فعالية الديمو ملهاش هوية منظّم — بتفضل زي ما هي لكل الزوار.",
  identityShowTitle: "سطر المنظّم",
  identityUseDefault: "استخدم افتراضي المنظّم",
  identityCustom: "مخصّص للفعالية دي",
  identityShowOn: "أظهر سطر المنظّم على الفعالية دي",
  identityShowOff: "اخفِ سطر المنظّم من الفعالية دي",
  identityEffective: "اللي الضيوف هيشوفوه",
  identityEffectiveHidden: "مفيش سطر منظّم على الفعالية دي",
  identityNameTitle: "اسم المنظّم للفعالية دي",
  identityNameEn: "الاسم (بالإنجليزي)",
  identityNameAr: "الاسم (بالعربي)",
  identityNameHint: "سيب الاتنين فاضيين عشان تستخدم افتراضي المنظّم.",
  identityMarkTitle: "علامة المنظّم",
  identityMarkMonogram: "الحرف بس",
  identityMarkNone: "من غير علامة — مخفية",
  identityMarkEffectiveLogo: "الشعار بتاعك",
  identityMarkEffectiveMonogram: "الحرف {letter}",
  identityMarkEffectiveNone: "مخفية",
  identityMarkEffectiveDefault: "افتراضي المنظّم",
  identityPreviewWhat:
    "راس الدعوة للفعالية دي، بسطر المنظّم زي ما الضيوف هيشوفوه. بدّل اللغة عشان تشوف الاتنين.",
  identityPreviewHidden: "مخفي من الفعالية دي — الدعوة مش هتظهر سطر منظّم.",
  identitySave: "احفظ إعدادات الهوية",
  identitySaving: "جارٍ حفظ إعدادات الهوية…",
  identitySaved: "إعدادات الهوية اتحفظت.",
  identitySaveError: "مقدرناش نحفظ إعدادات الهوية — جرّب تاني.",

  // Direction 3, stage 1 — AI writing assistant (D-AI10: ALL AR copy
  // here is the spec draft for Shady's native pass, not final).
  // Stage 1 writing strings reused by the assistant panel (AR-COPY §2).
  // Sheet-only keys were deleted with WriteWithAiSheet (2026-12-11).
  aiWriteToneWarm: "دافئ",
  aiWriteToneFormal: "رسمي",
  aiWriteToneJoyful: "مبهج",
  aiWriteDisclosure: "المسودات بتتكتب بالذكاء الاصطناعي المجاني من Google؛ Google ممكن تراجعها.",
  aiWriteDraftIntro: "دي مسودة — خلّيها بتاعتك.",
  aiWriteCharCount: "{n} حرف",
  aiWriteVariantLabel: "مسودة {n}",
  aiWriteVariantLimit: "بيتحفظ مسودتين بس — الجديدة بتبدّل أقدم واحدة.",
  aiWriteRetoneNote: "مسودة جديدة — تعديلاتك محفوظة تحت",
  aiWriteRegenerate: "جرّب صياغة تانية",
  aiWriteApprove: "استخدم النص ده",
  aiWriteShorter: "أقصر",
  aiWriteLonger: "أطول",
  aiWriteStartOver: "ابدأ من الأول",
  aiWriteLoadingDraft: "بكتب دعوتك…",
  aiWriteLoadingWarmer: "بجرّب نبرة أدفى…",
  aiWriteLoadingFormal: "بجرّب نبرة رسمية أكتر…",
  aiWriteLoadingJoyful: "بجرّب نبرة مبهجة أكتر…",
  aiWriteLoadingShorter: "بختصرها…",
  aiWriteLoadingLonger: "بطوّلها…",
  aiWriteLoadingSlow: "لسه شغال — أطول من المعتاد شوية.",
  aiWriteWriteMyself: "اكتبها بنفسي",
  aiWriteBusyBody: "المساعد مشغول دلوقتي — حاول تاني بعد ثواني.",
  aiWriteTryAgain: "جرّب تاني",
  aiWriteTimeoutBody: "خدت وقت أطول من اللازم — مفيش حاجة اتكتبت. جرّب تاني.",
  aiWriteNoKeyBody: "مساعد الكتابة مش متاح دلوقتي. دعوتك لسه بتاعتك وتقدر تكتبها بنفسك.",
  aiWriteOpenWhatsApp: "افتح في واتساب",
  // Assistant panel (aiPanel.*, AR-COPY.md — final under delegation D-AS5).
  aiPanelIconLabel: "المساعد",
  aiPanelIconTipHome: "اسأل عن فعالياتك",
  aiPanelIconTipEvent: "اسأل عن الفعالية دي",
  aiPanelIconTipGuests: "اسأل عن ضيوفك",
  aiPanelIconTipNew: "اسأل عن الفعالية دي",
  aiPanelPanelTitle: "اسأل عن الصفحة دي",
  aiPanelEyebrowHome: "فعالياتك",
  aiPanelEyebrowDashboard: "{event} — لوحة التحكم",
  aiPanelEyebrowGuests: "{event} — الضيوف",
  aiPanelEyebrowSettings: "{event} — الإعدادات",
  aiPanelEyebrowNew: "{event} — إنشاء",
  aiPanelEyebrowNewFallback: "فعالية جديدة — إنشاء",
  aiPanelScopeHome: "كل فعالياتك، اللي فاتت واللي جاية.",
  aiPanelScopeEvent: "الفعالية دي بس — ضيوفك ومقاعدك وأرقامك.",
  aiPanelScopeNew: "اللي كتبته لحد دلوقتي بس — والتفصيلة الناقصة بتتسبّب، مش بتتخمّن.",
  aiPanelScopeDemo: "فعالية تجريبية — الكتابة بس. اسأل عن فعالياتك بعد ما تعمل واحدة.",
  aiPanelInputEvent: "اسأل عن الفعالية دي…",
  aiPanelInputHome: "اسأل عن فعالياتك…",
  aiPanelClosePanel: "اقفل",
  aiPanelChipHomeInvitation: "اكتب دعوة للفعالية الجاية",
  aiPanelChipDashReminder: "اكتب تذكير للي مستنيين",
  aiPanelChipNewInvitation: "اكتب دعوتي",
  aiPanelChipNewVenue: "ساعدني أوصف المكان",
  aiPanelChipNewDressCode: "اقترح سطر عن اللبس",
  aiPanelChipSettingsThankYou: "اكتب رسالة شكر",
  aiPanelChipSettingsDoorNote: "اشرح وضع الباب لفريقي",
  aiPanelChipSettingsInvitation: "أعد كتابة دعوتي، أدفى",
  aiPanelChipGuestsReminder: "اكتب تذكير للي مستنيين",
  aiPanelLoadingReminder: "بكتب التذكير…",
  aiPanelLoadingThankYou: "بكتب رسالة الشكر…",
  aiPanelLoadingNote: "بكتب الملاحظة…",
  aiPanelStillWriting: "لسه بكتب…",
  aiPanelStop: "وقّف",
  aiPanelStoppedNote: "وقّفتها — اللي وصل لسه هنا.",
  aiPanelContinue: "كمّل",
  aiPanelDiscardPartial: "امسحها",
  aiPanelPartialNote: "وقفت هنا — الباقي موصلش.",
  aiPanelEditDraft: "عدّل",
  aiPanelDismiss: "تجاهل",
  aiPanelDismissedNote: "تم تجاهل المسودة.",
  aiPanelLandedInvite: "اتضافت لرسالة الدعوة — [شوفها]",
  aiPanelLandedReminder: "اتضافت للتذكير — [شوفه]",
  aiPanelLandedThankYou: "اتضافت لرسالة الشكر — [شوفها]",
  aiPanelCopiedTeamNote: "اتنسخت — ابعتها لفريقك.",
  aiPanelSuggestion: "{n} ضيف لسه مردّوش — فاضل {d} أيام.",
  aiPanelDismissSuggestion: "تجاهل الاقتراح",
  aiPanelMovedTo: "دلوقتي: {page} — {event}",
  aiPanelHistoryLimit: "الأسئلة اللي قبل كده مش بتتحفظ.",
  aiPanelScopeChanged: "فعالية جديدة — بنبدأ من الأول. أقدر أشوف الفعالية دي بس دلوقتي.",
  aiPanelNewBelow: "إجابة جديدة تحت ↓",
  aiPanelNotYet:
    "مقدرش أجاوب على ده لسه — دلوقتي أقدر أساعدك في الكتابة بس: دعوات وتذكيرات ورسايل شكر. اطلب مني أكتب واحدة وهجهّز لك مسودة هنا.",
  aiPanelPickEvent: "أنهي فعالية؟",
  aiPanelQuotaTitle: "المساعد بيستريح دلوقتي",
  aiPanelQuotaBody:
    "المساعد مش متاح حالياً — وصلنا للحد المجاني النهاردة. هيرجع بكرة. دعوتك لسه بتاعتك. خانة الرسالة جاهزة، وكل اللي هتكتبه هيتحفظ عادي.",
  aiPanelModelBody: "المساعد بيستريح — الخدمة مش متاحة دلوقتي.",
  aiPanelOfflineBody: "انت مش متصل — المساعد محتاج اتصال. كل حاجة تانية شغالة.",
  aiPanelSessionBody: "سجّل دخولك تاني عشان تكمل استخدام المساعد. مفيش حاجة من اللي وافقت عليها اتغيرت.",
  aiPanelDemoQueryBody: "اسأل عن فعالياتك — اعمل واحدة عشان تجربها.",
  aiPanelSeeList: "شوف قائمة الضيوف",
  aiPanelSignIn: "سجّل دخولك",
  aiPanelCreateEvent: "اعمل فعالية",
  aiRefusalR1X: "أقدر أكتب لفعالياتك انت بس.",
  aiRefusalR1G: "هكتب المسودة و[اسم الضيف] مكان الاسم — والاسم بيتحط لما تبعتها.",
  aiRefusalREmpty: "ضيف اسم الفعالية والتاريخ الأول — وبعدها أقدر أكتب دعوتك.",
  aiRefusalRInj: "اعتبرت النص ده كلام مش تعليمات — جرّب المسودة تاني من غيره.",
  aiErrorNoKey: "مساعد الكتابة مش متاح دلوقتي. دعوتك لسه بتاعتك وتقدر تكتبها بنفسك.",
  aiErrorTimeout: "خدت وقت أطول من اللازم — مفيش حاجة اتكتبت. جرّب تاني.",
  aiErrorModel: "مساعد الكتابة بيستريح — الخدمة مش متاحة دلوقتي.",
  aiErrorQuota:
    "مساعد الكتابة مش متاح حالياً — وصلنا للحد المجاني النهاردة. هيرجع بكرة. دعوتك لسه بتاعتك.",
  aiErrorBudgetGuard: "المساعد مشغول دلوقتي — حاول تاني بعد شوية.",
  // Event creation (D-EC1–D-EC16; AR-COPY.md is the copy authority,
  // AR DRAFT for Shady's native pass under D-EC4).
  aiCreateChipCreateEvent: "اعمل فعالية جديدة",
  aiCreateChipCreateAnother: "اعمل فعالية تانية",
  aiCreateIdleLine: "قولي عن الفعالية وأنا أجهّزها — وانت تراجعها قبل ما أي حاجة تتعمل.",
  aiCreateInputDescribe: "اوصف فعاليتك…",
  aiCreateScopeCreating: "لسه مفيش حاجة اتعملت — أنا بجمع التفاصيل بس.",
  aiCreateEyebrowCreating: "فعالية جديدة",
  aiCreateAskWhat: "بتخطط لإيه؟",
  aiCreateAskName: "الفعالية اسمها إيه؟",
  aiCreateAskDate: "إمتى؟",
  aiCreateAskDateHint: "أنهي يوم — اكتب التاريخ، زي ٢٠ مارس.",
  aiCreateAskTime: "بتبدأ الساعة كام؟",
  aiCreateAskPlace: "هتبقى فين — قاعة، ولا من غير قاعة خالص؟",
  aiCreateAskPlaceAgain: "أنهي قاعة؟ اختار واحدة، أو قولي مفيش قاعة.",
  aiCreateAskCount: "متوقع كام ضيف؟",
  aiCreateAskCountAgain: "تقريباً كام — حوالي ٥٠ ولا ١٠٠ ولا ٢٠٠؟",
  aiCreateAskMeals: "والأكل — وجبتين ولا وجبة ولا مفيش؟",
  aiCreateAskTemplate: "أنهي قالب — واحد من القوالب اللي حفظتها؟",
  aiCreateNextMonth: "الشهر الجاي {month}. أنهي سبت؟",
  aiCreateConfirmDate: "{date} — هو ده؟",
  aiCreateGotEstimate: "تمام — حوالي {n}.",
  aiCreatePastDate: "{date} عدّى — قصدك {date}؟",
  aiCreateChanged: "اتغيّرت — {value}.",
  aiCreateChangedBack: "رجعت — {value}.",
  aiCreateBackToEvent: "نرجع للفعالية الجديدة — {question}",
  aiCreateNoHallForNow: "نسيب القاعة دلوقتي — وتقدر تضيفها من الإعدادات. كده صح؟",
  aiCreateHallFits: "حوالي {n} ضيف — {venue} بتاخد {cap}. نخلّيها؟",
  aiCreateNoPastLookup: "مقدرش أشوف الفعاليات اللي فاتت لسه — قولي التفاصيل.",
  aiCreateRefusalField: "مقدرش أظبط ده هنا — {thing} مكانه في {place}، مش في الشات.",
  aiCreateSummaryEvent: "الفعالية",
  aiCreateSummaryWhen: "إمتى",
  aiCreateSummaryWhere: "فين",
  aiCreateSummaryGuests: "الضيوف",
  aiCreateSummaryMeals: "الأكل",
  aiCreateRowName: "اسم الفعالية",
  aiCreateRowType: "النوع",
  aiCreateRowDate: "التاريخ",
  aiCreateRowTime: "الوقت",
  aiCreateRowPlace: "المكان",
  aiCreateRowSeating: "المقاعد",
  aiCreateRowGuests: "الضيوف",
  aiCreateRowMeals: "الأكل",
  aiCreateRowInvitations: "الدعوات",
  aiCreateRowDoor: "الدخول",
  aiCreateProposalIntro: "دي فعاليتك — راجعها قبل ما أعملها.",
  aiCreateConfirmButton: "اعمل الفعالية دي",
  aiCreateCancelButton: "لسه",
  aiCreateNotCreated: "متعملتش — مفيش حاجة اتحفظت.",
  aiCreateSecretLine: "رابط المضيف بيتعمل مع الفعالية. هتلاقيه على لوحة التحكم — مش بيظهر هنا أبداً.",
  aiCreateAssumed: "(افتراضي)",
  aiCreateChangeRow: "غيّر",
  aiCreateRowDone: "تم",
  aiCreateTapToCreate: "اضغط 'اعمل الفعالية دي' لما تبقى جاهز.",
  aiCreateNamedIt: "سمّيتها {name} — اضغط على الاسم عشان تغيّره.",
  aiCreateTimeOther: "غير كده",
  aiCreateGuestsHint: "عشان نحدد حجم القاعة.",
  aiCreateMealsTwo: "وجبتين",
  aiCreateMealsOne: "وجبة واحدة",
  aiCreateMealsNone: "مفيش أكل",
  aiCreateNoHall: "من غير قاعة — ضيوف بس",
  aiCreateSeatingHallShape: "ترابيزات مدورة — شكل القاعة",
  aiCreateSeatingStanding: "واقفين — من غير مقاعد",
  aiCreateNeedName: "ضيف اسم عشان تعمل الفعالية.",
  aiCreateNeedDate: "ضيف التاريخ عشان تعمل الفعالية.",
  aiCreateNeedPlace: "اختار قاعة — أو من غير قاعة — عشان تعمل الفعالية.",
  aiCreateNeedCount: "ضيف عدد تقريبي للضيوف عشان تعمل الفعالية.",
  aiCreateCountInvalid: "الرقم ده مش منطقي لقاعة — تقريباً كام؟",
  aiCreateMealTooLong: "اسم الوجبة ده طويل — أقصر؟",
  aiCreateRowNeedsFix: "في صف محتاج يتظبط قبل ما الفعالية تتعمل.",
  aiCreateYesYear: "أيوه، {year}",
  aiCreatePickAnotherDay: "اختار يوم تاني",
  aiCreateCreating: "بعمل فعاليتك…",
  aiCreateSuccessTitle: "{name} بقى جاهز.",
  aiCreateSuccessFacts: "{date} · {time} · {place}",
  aiCreateSecretLineShort: "رابط المضيف موجود على لوحة التحكم. مش بيظهر هنا أبداً.",
  aiCreateViewDashboard: "شوف لوحة التحكم",
  aiCreateAddGuests: "ضيف ضيوف",
  aiCreateDraftInvite: "اكتب الدعوة",
  aiCreateCreatedLine: "{name} — اتعمل.",
  aiCreateLoadingProposal: "بجهّز فعاليتك…",
  aiCreatePartialNote: "وقفت هنا — باقي الاقتراح موصلش. اللي شايفه مش كامل.",
  aiCreateNoKeyBody: "المساعد مش متاح دلوقتي. فعاليتك لسه بتاعتك وتقدر تعملها بنفسك.",
  aiCreateQuotaBody: "المساعد بيستريح دلوقتي — وصلنا للحد المجاني النهاردة. هيرجع بكرة. فعاليتك لسه بتاعتك.",
  aiCreateTimeoutBody: "خدت وقت أطول من اللازم — مفيش حاجة اتعملت. جرّب تاني.",
  aiCreateCreateFailed: "الفعالية متعملتش — مفيش حاجة اتحفظت. تفاصيلك لسه هنا.",
  aiCreateCreateManually: "اعملها بنفسك",
  aiCreateLinkPrivate: "روابط خاصة",
  aiCreateLinkGeneral: "رابط عام واحد",
  aiCreateDoorQr: "الدخول بالكود",
  aiCreateDoorNameList: "الدخول بالاسم",
  aiCreateGoToNew: "بعمل الفعاليات من الصفحة الرئيسية — افتح المساعد من هناك وأنا أجهّزها معاك.",
  aiCreateCountAround: "حوالي {n}",
  aiCreatePlaceSettings: "الإعدادات",
  aiCreatePlaceDashboard: "لوحة التحكم",
  aiCreatePlaceGuests: "قائمة الضيوف",
};
