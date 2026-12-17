# الدخول بالبصمة وزر Google/Microsoft — القرار ببساطة

Auth decision (passkeys + providers), 2026-12-17. This doc explains
the decision in plain Arabic first, then English. It flips no flag,
holds no secret, and changes no behaviour while
`AUTH_BETTER_ENABLED` is OFF. Console steps live in
`docs/provider-setup-checklist.md`; operator passkey design in
`docs/operator-passkey-design.md`; account layers in
`docs/account-model.md`.

## القرار في سطرين

دلوقتي (تحضير بس، من غير تشغيل): إيميل وكلمة سر زي ما هما،
ونجهّز زرّين «الدخول بـ Google» و«الدخول بـ Microsoft».
البصمة (Passkey) بعد الدومين الخاص. رابط الدخول بالإيميل
(Magic Link) بعدين. Facebook بعدين أو لأ خالص.

## يعني إيه Provider؟ (زر Google / Microsoft)

يعني المنظّم يدوس زرار واحد «الدخول بـ Google»، جوجل نفسه
يتأكد هو مين (ببصمته أو كلمة سره عند جوجل)، ويرجّعه عندنا
داخل حسابه — من غير ما يعمل كلمة سر جديدة عندنا ومن غير ما
نشوف كلمة سر جوجل بتاعته أصلًا. نفس الكلام Microsoft للي
عنده Outlook أو حساب شغل. دي أسهل طريقة دخول للناس، وعشان
كده هي اللي بتتجهّز الأول.

أمانها عندنا: لو إيميل جوجل طابق حساب قديم عندنا بكلمة سر،
مش بنربطهم ببعض تلقائيًا أبدًا — بنطلب كلمة سر الحساب القديم
الأول. كده محدش يقدر يسبق ويسجّل بإيميل غيره ويخطف حسابه.

## يعني إيه Passkey؟ (البصمة)

يعني الدخول ببصمة صباعك أو وشك أو رقم قفل موبايلك، بدل كلمة
السر خالص — زي ما بتفتح موبايلك. الموبايل بيحتفظ بمفتاح سري
جواه ما بيطلعش منه أبدًا، وإحنا عندنا الجزء العلني بس، فمفيش
كلمة سر تتسرّب أو تتنسي أو تتكتب في موقع مزيف. دي أقوى طريقة،
وخصوصًا لحسابك إنت كمشغّل المنصة (Operator) اللي بيفتح كل حاجة.

## ليه البصمة تستنى الدومين الخاص؟

لأن البصمة مربوطة باسم الدومين نفسه (المتصفح بيختمها على
الدومين اللي اتعملت عليه). لو عملناها دلوقتي على
`seat-invitation.vercel.app` وبعدين نقلنا لدومين خاص، كل بصمة
اتعملت هتبقى بلا قيمة ولازم تتعمل من الأول — ولو ده حساب
المشغّل، ممكن يقفل عليك برّه. عشان كده: الدومين الخاص الأول،
وبعدين البصمة مرة واحدة صح. وزرّين Google/Microsoft مش
عندهم المشكلة دي: تغيير الدومين عندهم مجرد تعديل رابط واحد
في إعداداتهم، فبيتجهّزوا دلوقتي عادي.

ولما البصمة تيجي لحساب المشغّل: جهازين على الأقل (موبايل +
لابتوب مثلًا)، عشان لو جهاز ضاع أو باظ التاني يدخّلك. ده شرط
مقفول في الكود أصلًا: أقل من بصمتين = القفل ما يشتغلش.

## Magic Link و Facebook؟

- **Magic Link** (رابط دخول بيوصلك على الإيميل): بعدين. محتاج
  دومين خاص عشان الإيميل يطلع باسمك وما يقعش في الـ Spam،
  ومحتاج خدمة إيميل. ولما ييجي هيبقى بطلب المنظّم نفسه بس —
  مفيش إرسال تلقائي أبدًا عندنا.
- **Facebook**: بعدين أو لأ. جمهوره عندنا أضعف من Google،
  ومراجعة Meta للتطبيق بتاخد وقت ومجهود. لو العملاء طلبوه
  نضيفه — الباب مفتوح، بس مش أولوية.

## مين يعمل إيه؟

**إنت (شادي) — بعدين، لما نقولك «دلوقتي»:** تعمل تطبيق الدخول
في Google Cloud Console وMicrosoft Entra وتحط المفاتيح في
Vercel على طول (مش في الشات أبدًا) — الخطوات بالضغطات في
`docs/provider-setup-checklist.md`. وبعد الدومين: تسجّل بصمتك
على جهازين. ده كل اللي عليك.

**إحنا (الكود) — اتعمل وبيتجهّز:** زرارين الدخول مربوطين
بـ Better Auth ورا فلاج مقفول، ربط الحسابات الآمن (من غير
ربط تلقائي بالإيميل)، وفحص جاهزية بيخفي أي زرار ناقص إعداد
بدل ما يكسّر الدخول، وبيحذّر لو الدومين المكتوب في الإعدادات
مش هو دومين الموقع الحقيقي. الضيف وفريق الباب ما يشوفوش أي
حاجة من ده: لا تسجيل ولا قفل ولا سعر.

## ترتيب التشغيل (كل خطوة لوحدها، وكلها مقفولة دلوقتي)

1. إيميل + كلمة سر (شغال دلوقتي، هو الأساس دايمًا).
2. Google + Microsoft (يتجهّزوا دلوقتي، يشتغلوا بفلاج بعد
   ما تعمل خطوات الكونسول ونختبر).
3. دومين خاص → بصمة المشغّل على جهازين → بعدها بس القفل.
4. Magic Link بعد الدومين وخدمة الإيميل. Facebook عند الطلب.

---

# Passkeys + providers — the decision in English

## Decision

Prepare now (nothing switched on): email/password stays the base,
Google + Microsoft sign-in buttons are staged behind
`AUTH_BETTER_ENABLED` (OFF). Passkeys wait for the custom domain.
Magic link later (needs the domain + email service). Facebook
later or never (weaker audience fit, Meta app review cost; the
door stays open if customers ask).

## What the words mean

- **Provider** = a "Continue with Google/Microsoft" button. The
  provider proves who the organizer is; we never see their Google
  password and they invent no new password with us. Account
  linking is never automatic by email match — an existing
  password account must prove its password first
  (pre-account-hijacking guard, `decideLink` in
  `src/features/auth/auth.ts`).
- **Passkey** = sign in with fingerprint/face/device PIN instead
  of a password. The private key never leaves the device; we
  store only the public key (`auth_passkeys`). Phishing-resistant
  by construction, and mandatory for the operator account before
  any enforcing access-lock stage, with **≥2 enrolled devices**
  so one lost device never locks Shady out (gate already in code:
  `operatorPasskeyGate`, `operatorPasskeyReadiness`).

## Why passkeys wait for the custom domain

A WebAuthn credential is bound to its Relying Party ID — the
domain it was enrolled on. Enrolling on
`seat-invitation.vercel.app` and later moving to a custom domain
orphans every enrolled key; for the operator that can mean
lockout. So: custom domain first, then enrol once, correctly
(RP ID = custom domain, `BETTER_AUTH_URL` and OAuth redirect
URIs move in the same step). Google/Microsoft have no such
binding — a domain move is one redirect-URI edit in each
console — which is why they are prepared now.

## Who does what

- **Shady, later, only when told:** create the OAuth apps in
  Google Cloud Console / Microsoft Entra and paste the secrets
  straight into Vercel (never chat) per
  `docs/provider-setup-checklist.md`; after the domain, enrol a
  passkey on two devices. Nothing else.
- **Us (code), done/staged:** Better Auth 1.7.30 config behind
  the OFF flag, safe linking matrix, provider tokens never at
  rest, and readiness validation that hides a half-configured
  button instead of breaking sign-in mid-round-trip.

## Readiness validation (what the code checks)

`providerReadiness()` in `src/features/auth/auth.ts`, surfaced by
`npm run flag-on:readiness` and the flag-on report. Codes only —
no env value ever leaves the verdict.

Blockers (button hidden, flip not ready):
`BETTER_AUTH_SECRET_MISSING_OR_SHORT`,
`BETTER_AUTH_URL_MISSING_OR_INVALID`,
`BETTER_AUTH_URL_NOT_ORIGIN` (path/query/credentials in the URL
corrupt the OAuth callback Better Auth builds from it),
`BETTER_AUTH_URL_LOOPBACK_IN_PRODUCTION` (a copied local `.env`
must never pass production readiness),
`PROVIDER_HALF_CONFIGURED` (exactly one of a provider's two vars
set), `NO_PROVIDER_CONFIGURED`.

Warnings (named, non-blocking — a domain move in progress is a
legitimate in-between state):
`BETTER_AUTH_URL_DOMAIN_MISMATCH_CANONICAL` (origin differs from
the canonical site origin — `NEXT_PUBLIC_SITE_URL`, else Vercel's
stable production host, else the known canonical base; the OAuth
callback would not match the console-registered redirect URI),
`BETTER_AUTH_URL_PREVIEW_HOST` (a per-deployment `*.vercel.app`
host — never a registered redirect origin, and a passkey
enrolled there is orphaned on the real domain),
`BETTER_AUTH_URL_NON_STANDARD_PORT`.

## NOT done (named, gated)

Flag flip, provider console setup (Shady), passkey enrolment
ceremony + `@better-auth/passkey` plugin (custom-domain round),
magic link, Facebook, custom domain itself. Guest/door surfaces
see none of this: no registration, lock, or price copy.

## Sources (official Better Auth docs, checked 2026-12-17)

- Passkey plugin — rpID/origin binding, `@better-auth/passkey`:
  https://better-auth.com/docs/plugins/passkey
- Google provider — redirect URI + `BETTER_AUTH_URL` baseURL
  (`redirect_uri_mismatch` if wrong):
  https://better-auth.com/docs/authentication/google
- Microsoft provider — Entra app, redirect URI, tenant:
  https://better-auth.com/docs/authentication/microsoft
- OAuth concepts — socialProviders clientId/clientSecret:
  https://better-auth.com/docs/concepts/oauth

Note: our `basePath` is `/api/auth/better`, so registered
redirect URIs are `…/api/auth/better/callback/google` and
`…/api/auth/better/callback/microsoft` (checklist §2–3), not
the docs' default `/api/auth/callback/…`.
