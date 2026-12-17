# الأقفال وخطوات الحسابات ببساطة — وإيه اللي نتعلمه من سهولة المحرّرات

## الخلاصة الأول

مش مطلوب منك أي خطوة دلوقتي. كل حاجة مكتوبة هنا مبنية
ومتجهّزة لكن **مطفية**، والمنصة شغالة زي ما هي. الصفحة دي
شرح بس: يعني إيه «قفل» و«مفتاح تشغيل» و«خطوات حسابات»،
وليه بنشغّل الحاجات على مراحل، وإيه اللي إحنا نخلّصه بنفسنا،
وإيه القليل اللي ما يقدرش يعمله غير صاحب الحساب نفسه.
مفيش سعر مكتوب هنا، ومفيش حاجة هتتبعت لأي حد تلقائياً،
والضيف وفريق الباب عمرهم ما هيشوفوا قفلاً ولا سعراً ولا
طلب تسجيل.

## يعني إيه «قفل» ويعني إيه «مفتاح تشغيل»؟

«القفل» هو قاعدة حماية أو تنظيم جوه المنصة: مثلاً «المناسبة
ما تتنشرش للضيوف قبل ما صاحبها يفعّلها». و«مفتاح التشغيل»
(بالإنجليزية Flag، وتتنطق «فلاج») هو زرار إعدادات عندنا
إحنا بس، بنشغّل بيه القاعدة دي أو نطفيها من غير ما نغيّر
الكود نفسه. تخيّله مفتاح نور في أوضة مقفولة: الأسلاك
واللمبة راكبين ومتجرّبين، بس النور مطفي لحد ما نقرر نشغّله.

ليه بنبني وبعدين نطفي؟ عشان نبني على مهلنا ونجرّب في مكان
آمن، وبعدين نشغّل يوم ما نكون جاهزين فعلاً — مش يوم ما
الكود يخلص. ولو حصل أي مشكلة بعد التشغيل، إطفاء المفتاح
بيرجّع المنصة لشكلها اللي قبله على طول، من غير ما نمسح
بيانات ومن غير ما ليلة شغالة تقف. وحتى لو المفتاح اتكتب
غلط في الإعدادات، المنصة بتعتبره مطفي — الغلطة بتودّي
للوضع الآمن، مش لوضع يقفل على الناس.

## الأقفال اللي عندنا، واحد واحد

كلها مطفية دلوقتي. الأسماء الإنجليزية دي أسماء المفاتيح
في الإعدادات، وجنب كل اسم معناه بالعربي:

- **قفل التفعيل** (`ACCESS_LOCK_MODE`): المناسبة تبدأ
  «مسودة» (يعني شغل خاص بصاحبها، روابط الضيوف لسه مش
  شغالة)، وبعد التفعيل تبقى «منشورة» (روابط الضيوف والباب
  تشتغل). ده القفل اللي بيفرّق بين التجهيز والإطلاق.
- **زرّا الدخول بـ Google وMicrosoft**
  (`AUTH_BETTER_ENABLED`): المنظّم يدخل بحسابه اللي عنده
  أصلاً بدل ما يعمل كلمة سر جديدة عندنا. الدخول بالإيميل
  وكلمة السر شغال زي ما هو، وده إضافة فوقه مش بديل عنه.
- **فريق العمل** (`TEAM_WORKSPACES`): كل واحد في فريق
  المنظّم له حسابه الخاص وصلاحيته الخاصة (واحد يعدّل،
  واحد يشوف بس)، بدل ما الكل يدخل بنفس الرابط أو نفس
  كلمة السر.
- **الحساب هو صاحب المناسبة**
  (`ORGANIZER_ACCOUNT_AUTHORITY`): المناسبة ملك حساب
  صاحبها وفريقه بصلاحياتهم، ومفيش «رابط سري» هو اللي
  بيحكم. رابط دعوة الضيف وكود فريق الباب حاجة تانية
  وبيفضلوا زي ما هما.
- **عمر الروابط** (`LINK_LIFETIME_MODE`): روابط المناسبة
  تتقفل بعد وقتها بدل ما تفضل مفتوحة للأبد.
- **مخزن الصور** (`PHOTO_OBJECT_STORAGE`): صور القاعات
  والمناسبات تتحفظ في مخزن ملفات مخصّص للصور بدل ما
  تزاحم بيانات المنصة في قاعدة البيانات (قاعدة البيانات
  هي المكان اللي بنحفظ فيه بيانات المناسبات والضيوف).

## ليه التشغيل على مراحل أحسن من التشغيل مرة واحدة؟

ده مبدأ معروف في الشغل الاحترافي اسمه «التفعيل التدريجي»
(Progressive Activation): نشغّل خطوة صغيرة، نتأكد إنها
سليمة على الواقع، وبعدين الخطوة اللي بعدها. قفل التفعيل
مثلاً له ثلاث مراحل بالترتيب، وممنوع نتخطى مرحلة:

1. **وضع المراقبة** (Shadow): القفل «بيتفرّج بس» — يسجّل
   إيه اللي كان هيتمنع لو كان شغال، لكنه ما بيمنعش حاجة
   فعلاً. كده نشوف بعينينا إن مفيش ليلة سليمة هتتأذى.
2. **التفعيل عند النشر بس**: القاعدة تشتغل على لحظة نشر
   المناسبة، وباقي الحاجات لسه تحت المراقبة.
3. **التفعيل الكامل**: القاعدة تشتغل على الكل.

وكل مفتاح بيشتغل لوحده في خطوة لوحده: زرّا الدخول غير
الفريق غير القفل. الفايدة ببساطة: لو حاجة وجعت، نعرف
هي إيه بالظبط ونطفيها هي بس، بدل ما نشغّل كل حاجة مرة
واحدة ونقعد ندوّر على الغلطة وسط الكل. وقبل أي مرحلة
فيها منع حقيقي، في فحوصات جاهزية لازم تعدّي الأول —
الفحص بيقول «جاهز» أو بيقول إيه الناقص بالاسم، ومش
بنعدّيه بالكلام.

## يعني إيه «أقل صلاحية ممكنة»؟

مبدأ أمان اسمه بالإنجليزية Least Privilege: كل شخص وكل
مفتاح ياخد الصلاحية اللي محتاجها لشغله بس، ولا حاجة
زيادة. أمثلة عندنا:

- عضو الفريق اللي شغله يتفرّج بس، صلاحيته «مشاهدة بس» —
  لو حسابه اتسرق، الضرر محدود.
- زر الدخول بـ Google بيطلب من Google الاسم والإيميل
  والصورة بس (دي اسمها «الأذونات» أو Scopes) — مش بيطلب
  أي حاجة تانية من حساب المنظّم.
- مفتاح مخزن الصور، يوم ما يتعمل، هيبقى لمخزن صورنا بس
  (قراءة وكتابة فيه هو بس)، مش مفتاح لحساب الشركة كله.
- حسابك إنت كمشغّل للمنصة (Operator، يعني صاحب المنصة
  اللي بيفتح كل حاجة) محمي بأقوى طريقة عندنا قبل ما
  أي قفل يمنع حد فعلاً.

الفايدة: الغلطة أو السرقة بتفضل صغيرة ومحصورة، بدل ما
مفتاح واحد يفتح كل الأبواب.

## يعني إيه «خطوات حسابات»؟ وليه صاحب الحساب بس؟

بعض الخدمات اللي المنصة هتستخدمها عايشة عند شركات تانية:
الدخول بـ Google عند Google، والدخول بـ Microsoft عند
Microsoft، ومخزن الصور عند Cloudflare (شركة بتأجّر مخازن
ملفات، والمخزن بتاعها اسمه R2)، وإعدادات موقعنا نفسه
عند Vercel (الشركة اللي مستضيفة الموقع). «خطوات الحسابات»
هي تجهيز حساباتنا عند الشركات دي: نفتح لوحة التحكم بتاعة
الشركة (Console، يعني صفحة الإعدادات عندهم)، نعرّف
المنصة عندهم، وناخد منهم مفاتيح سرية (Secret، يعني كلمة
سر طويلة بين المنصة والشركة) نحطها في إعدادات الموقع.

الخطوات دي ما يقدرش يعملها غير صاحب الحساب لثلاثة أسباب
بسيطة:

1. **الهوية والموافقة**: الشركة عايزة صاحب الحساب نفسه
   يوافق على شروطها ويثبت هو مين. دي موافقة قانونية
   باسمك، محدش يقدر يوافق بدالك.
2. **وسيلة الدفع**: بعض الشركات بتطلب وسيلة دفع مسجّلة
   في الحساب قبل ما تفعّل الخدمة، حتى لو الاستخدام
   الحالي مش هيتخصم منه حاجة وقتها. ده حصل مع مخزن
   الصور R2: تفعيله بيحتاج وسيلة دفع على حساب
   Cloudflare. بطاقتك إنت، فإنت اللي تسجّلها بنفسك —
   ويوم القرار نتحقق من شروط الشركة وقتها قبل أي خطوة.
3. **المفاتيح السرية ما بتسافرش**: المفتاح السري بيتنقل
   من لوحة تحكم الشركة لإعدادات الموقع على طول، عمره ما
   يعدّي على الشات ولا يتصوّر ولا يتكتب في ملف. اللي
   بيفتح اللوحة هو اللي بينقله، فطبيعي يكون صاحب الحساب.

تفصيلة تانية: طريقة الدخول بـ Google/Microsoft اسمها
تقنياً OAuth (تتنطق «أو-أوث»)، ومعناها ببساطة «تفويض
دخول»: المنظّم يوافق عند Google إن Google يقولنا «أيوه،
ده صاحب الحساب ده»، من غير ما نشوف كلمة سر Google بتاعته
أصلاً. تجهيز التفويض ده عند Google وMicrosoft هو من
خطوات الحسابات اللي فوق.

## ليه البصمة تستنى اسم الموقع الخاص؟

«البصمة» (Passkey) هي الدخول ببصمة صباعك أو وشك أو رقم
قفل موبايلك بدل كلمة السر. البصمة مربوطة باسم الموقع
نفسه (الدومين، يعني عنوان الموقع الرسمي): المتصفح بيختمها
على الاسم اللي اتعملت عليه. لو عملناها على العنوان الحالي
وبعدين نقلنا لاسم خاص، كل بصمة اتعملت هتبقى بلا قيمة
ولازم تتعمل من الأول — ولو ده حساب المشغّل، ممكن يقفل
عليك برّه. عشان كده الترتيب الصح: الاسم الخاص الأول،
وبعدين البصمة مرة واحدة على جهازين (موبايل ولابتوب
مثلاً) عشان لو جهاز ضاع التاني يدخّلك. زرّا Google
وMicrosoft ما عندهمش المشكلة دي: تغيير الاسم عندهم
تعديل رابط واحد في إعداداتهم.

## إحنا نخلّص إيه بنفسنا، وإنت تعمل إيه؟

**إحنا نخلّصه بنفسنا (شغل هندسي، مش محتاجك):**

- بناء كل قفل ومفتاح وفحوصات الجاهزية، وتجربتها في مكان
  آمن قبل ما تقرب من الموقع الحي.
- حماية المناسبات الموجودة أصلاً: أي مناسبة اتعملت قبل
  القفل بتفضل شغالة زي ما هي، محدش بيتحاسب بأثر رجعي.
- تشغيل كل مرحلة لوحدها، والتأكد على الموقع الحي بعدها
  إن الضيف والباب زي ما هما، وإطفاء أي مفتاح فوراً لو
  حاجة وجعت.
- تجهيز الخطوات مكتوبة بالضغطات، بحيث خطوتك تبقى تنفيذ
  بس، مش بحث وتجريب.
- مراقبة حدود الخدمات والتكاليف، وتنبيهك قبل أي خطوة
  فيها دفع — برقمها وسببها وقتها، مش قبل كده.

**إنت بس اللي تقدر تعمله (لما نقولك «دلوقتي»، مش قبلها):**

- توافق على حسابات الشركات وتفتح لوحات تحكمها بنفسك:
  Google وMicrosoft للدخول، وCloudflare لمخزن الصور
  يوم ما نقرر نشغّله.
- تسجّل وسيلة الدفع لو شركة طلبتها للتفعيل، وتحط تنبيه
  على حسابك لو حبيت.
- تنقل المفاتيح السرية من لوحة التحكم لإعدادات الموقع
  على طول، وتقولنا «تمام» بس — من غير ما تبعت المفتاح
  نفسه لأي حد.
- تختار اسم الموقع الخاص من قائمة جاهزة هنعرضها عليك،
  وبعدها تسجّل بصمتك على جهازين.

## إيه اللي نتعلمه من سهولة Higgsfield؟

Higgsfield منصة بيعمل عليها شادي فيديوهات، وسهولتها
ملحوظة: الواحد بيحس إنه بيخلّص من غير ما يتوه. إحنا
بنتعلّم منها المبدأ بس — مش بننسخ شكلها ولا ألوانها ولا
كلامها، وشغلنا له هويته الخاصة. أربعة دروس بنطبّقها
على محرّر العوالم والمناسبات عندنا:

1. **شاشة عمل واحدة**: كل الشغل في مكان واحد قدامك،
   بدل التنقّل بين صفحات كتير وكل صفحة بشكل. عندنا:
   اختيار العالم وتعديل المناسبة ومعاينتها من مكان واحد
   مفهوم.
2. **قوالب جاهزة تبدأ منها**: ما تبدأش من صفحة فاضية
   مرعبة؛ تبدأ من شكل جاهز قريب من اللي في دماغك
   وتعدّله. عندنا: كل مناسبة لها عالمها وقالبها اللي
   يليق بيها، وكل حاجة فيه قابلة للتعديل.
3. **المعاينة هي النتيجة**: اللي شايفه وانت بتعدّل هو
   نفسه اللي هيشوفه الضيف، من غير مفاجآت بعد النشر.
   عندنا: تشوف الدعوة بعين الضيف قبل ما تبعت الرابط.
4. **اختيارات قليلة وواضحة**: في كل لحظة اختيارات
   معدودة مفهومة وخطوة جاية واحدة واضحة، بدل عشرين
   زرار بيتنافسوا. اللي عايز تفاصيل أكتر يلاقيها، بس
   مش مفروضة على الكل.

## إيه اللي مش هيحصل

- مش هنشغّل أي قفل قبل فحوصات جاهزيته ما تعدّي، ومش
  هنشغّل كذا حاجة مرة واحدة.
- مفيش إرسال تلقائي أبداً: أي رسالة أو رابط بيتبعت
  بإيد إنسان قرر يبعته.
- مفيش مفتاح سري هيعدّي على الشات أو يتصوّر أو يتكتب
  في ملف.
- مفيش سعر هيتعلن من الصفحة دي ولا من غير قرارك.
- الضيف وفريق الباب مش هيشوفوا قفلاً ولا سعراً ولا طلب
  تسجيل، في أي مرحلة.

للتفاصيل التقنية بعد الشرح ده: `docs/flag-on-readiness.md`
(مراحل التشغيل وفحوصاتها)، `docs/provider-setup-checklist.md`
(خطوات لوحات التحكم بالضغطات)، `docs/auth-passkeys-providers.md`
(قرار الدخول والبصمة)، `docs/object-storage-r2.md`
(قرار مخزن الصور)، `docs/decisions-plain.md`
(خريطة قرارات الأسعار واسم الموقع).

---

## English — the same, plainly

### Summary first

Nothing is required from Shady now. Everything described here
is built and staged but **switched off**, and the platform
runs as it does today. This page only explains: what a lock
and a flag are, what "account steps" mean, why we switch
things on in stages, what we finish ourselves, and the small
part only the account owner can do. No price is stated here,
nothing is ever sent automatically, and guests and the door
team never see a lock, a price, or a registration request.

### What "lock" and "flag" mean

A lock is a protection or ordering rule inside the platform —
for example, "an event does not open to guests before its
owner activates it". A flag (feature flag) is a settings
switch only we control: it turns that rule on or off without
changing the code. Think of a light switch in a closed room:
the wiring and the bulb are installed and tested, but the
light stays off until we decide to switch it on.

We build first and switch on later so the work can be tested
somewhere safe, and so switching on happens when we are truly
ready — not merely when the code is finished. If anything
hurts after a switch-on, turning the flag off returns the
platform to its previous shape at once, with no data deleted
and no live night stopped. Even a mistyped flag value is read
as off: a mistake fails toward the safe state, never toward
locking people out.

### Our locks, one by one

All of them are off today. The English names are the setting
names; each line says what it means in plain words:

- **Activation lock** (`ACCESS_LOCK_MODE`): an event starts
  as a draft (private work; guest links not live yet) and
  becomes published after activation (guest and door links
  work). This lock separates preparing from launching.
- **Google and Microsoft sign-in buttons**
  (`AUTH_BETTER_ENABLED`): the organizer signs in with an
  account they already have instead of inventing a new
  password with us. Email-and-password sign-in keeps working;
  this sits beside it, not instead of it.
- **Team workspaces** (`TEAM_WORKSPACES`): each person on
  the organizer's team has their own account and their own
  permission (one edits, one only views), instead of everyone
  sharing one link or one password.
- **The account owns the event**
  (`ORGANIZER_ACCOUNT_AUTHORITY`): the event belongs to its
  owner's account and team permissions; no secret link is in
  charge. Guest invitation links and the door credential are
  separate things and stay as they are.
- **Link lifetime** (`LINK_LIFETIME_MODE`): event links
  close after their time instead of staying open forever.
- **Photo storage** (`PHOTO_OBJECT_STORAGE`): hall and event
  photos live in a file store made for photos, instead of
  crowding the database (the place event and guest data is
  kept).

### Why staged switch-on beats all-at-once

The professional principle is progressive activation: switch
on one small step, confirm it is healthy in the real world,
then take the next step. The activation lock, for example,
has three stages in order, and skipping a stage is refused:

1. **Shadow mode**: the lock only watches — it records what
   it would have blocked, but blocks nothing. We see with our
   own eyes that no healthy night would be hurt.
2. **Enforce at publish only**: the rule applies at the
   moment of publishing; the rest is still only watched.
3. **Full enforcement**: the rule applies everywhere.

Each flag also switches on alone, in its own step: sign-in
buttons, team, and the lock are separate. The benefit is
simple: if something hurts, we know exactly what it is and
switch only that off, instead of switching everything on at
once and hunting for the fault among all of it. Before any
stage that truly blocks, readiness checks must pass first —
the check says "ready", or names what is missing; it is never
talked past.

### What "least privilege" means

Least privilege is a safety principle: every person and every
key gets only the permission their job needs, nothing extra.
Examples with us:

- A team member whose job is to look gets view-only access —
  if their account is stolen, the damage stays small.
- The Google sign-in button asks Google only for name, email
  and picture (these permissions are called scopes) — nothing
  else from the organizer's account.
- The photo-storage key, when it is created, will work only
  on our photo store (read and write there), not as a key to
  the whole company account.
- Shady's own operator account (the platform owner's account,
  the one that can open everything) is protected by our
  strongest method before any lock truly blocks anyone.

The benefit: a mistake or a theft stays small and contained,
instead of one key opening every door.

### What "account steps" mean, and why only the owner

Some services the platform will use live at other companies:
Google sign-in at Google, Microsoft sign-in at Microsoft, the
photo store at Cloudflare (a company that rents file storage;
its store is called R2), and our own site's settings at
Vercel (the company hosting the site). "Account steps" are
preparing our accounts at those companies: opening the
company's control panel (its console, meaning its settings
pages), registering the platform with them, and taking secret
keys from them (a secret is a long password shared between
the platform and the company) into the site's settings.

Only the account owner can do these steps, for three plain
reasons:

1. **Identity and consent**: the company wants the account
   owner personally to accept its terms and prove who they
   are. That is a legal agreement in Shady's name; nobody can
   agree on his behalf.
2. **Payment method**: some companies require a payment method
   recorded on the account before enabling a service, even
   when current use would not be charged at that time. That
   is the case for the R2 photo store: enabling it needs a
   payment method on the Cloudflare account. It is Shady's
   card, so Shady records it himself — and on decision day we
   re-check the company's terms at that time before any step.
3. **Secrets never travel**: a secret key moves straight from
   the company's console into the site's settings, never
   through chat, never in a screenshot, never in a file. The
   person who opens the console is the person who moves it,
   so naturally that is the account owner.

One more word: sign-in with Google/Microsoft is technically
called OAuth, and it simply means delegated sign-in: the
organizer agrees at Google that Google may tell us "yes, this
is that account's owner", without us ever seeing their Google
password. Preparing that delegation at Google and Microsoft
is part of the account steps above.

### Why the passkey waits for the custom domain

A passkey is signing in with fingerprint, face, or device PIN
instead of a password. A passkey is bound to the site's own
name (the domain, meaning the site's official address): the
browser stamps it with the name it was created on. Created on
today's address and then moved to a custom name, every
passkey becomes worthless and must be made again — and for
the operator account that could lock Shady out. So the order
is: custom name first, then the passkey once, on two devices
(phone and laptop, say) so one lost device never locks him
out. The Google and Microsoft buttons do not have this
problem: a name change there is one link edited in their
settings.

### What we finish ourselves, and what only Shady does

**We finish ourselves (engineering work, no Shady needed):**

- Building every lock, flag and readiness check, and testing
  them somewhere safe before they come near the live site.
- Protecting existing events: any event created before the
  lock keeps working as it is; nobody is charged backwards.
- Switching on each stage alone, verifying on the live site
  afterwards that guests and door are unchanged, and switching
  any flag off at once if something hurts.
- Writing the steps out click by click, so Shady's part is
  execution only, not research and trial.
- Watching service limits and costs, and warning before any
  step that involves payment — with its amount and reason at
  that time, not before.

**Only Shady can do (when we say "now", not before):**

- Accept the companies' accounts and open their consoles
  himself: Google and Microsoft for sign-in, and Cloudflare
  for the photo store on the day we decide to enable it.
- Record a payment method if a company requires one to
  enable a service, and set an account alert if he wishes.
- Move secret keys straight from console to site settings,
  and tell us only "done" — without sending the key itself to
  anyone.
- Choose the site's custom name from a ready shortlist we
  present, and afterwards enrol his passkey on two devices.

### What we learn from Higgsfield's ease

Higgsfield is a platform Shady makes videos on, and its ease
is noticeable: you finish without getting lost. We learn the
principle only — we do not copy its shape, colours or words,
and our work keeps its own identity. Four lessons we apply to
our worlds and event editor:

1. **One work screen**: all the work in one place in front of
   you, instead of moving between many pages that each look
   different. With us: choosing the world, editing the event
   and previewing it from one understandable place.
2. **Ready templates to start from**: never start from a
   frightening blank page; start from a ready shape close to
   what you have in mind and adjust it. With us: each occasion
   has its own world and fitting template, and everything in
   it is editable.
3. **Preview is the output**: what you see while editing is
   exactly what the guest will see, with no surprises after
   publishing. With us: see the invitation through the
   guest's eyes before sending the link.
4. **Few, clear choices**: at any moment, a counted number of
   understandable choices and one clear next step, instead of
   twenty buttons competing. Whoever wants more detail finds
   it, but it is not forced on everyone.

### What will not happen

- No lock switches on before its readiness checks pass, and
  several things never switch on at once.
- No automatic sending, ever: every message or link is sent
  by a human who decided to send it.
- No secret key passes through chat, a screenshot, or a file.
- No price is announced by this page, or without Shady's
  decision.
- Guests and the door team never see a lock, a price, or a
  registration request, at any stage.

Technical detail after this explanation:
`docs/flag-on-readiness.md` (switch-on stages and checks),
`docs/provider-setup-checklist.md` (console steps, click by
click), `docs/auth-passkeys-providers.md` (sign-in and
passkey decision), `docs/object-storage-r2.md` (photo-store
decision), `docs/decisions-plain.md` (price and site-name
decision map).
