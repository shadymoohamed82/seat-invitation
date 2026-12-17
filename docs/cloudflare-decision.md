# قرار Cloudflare — نأخذ إيه، وإمتى، وإيه لأ

<!-- Arabic summary first (plain, for Shady), English technical
     section after. Checked against official Cloudflare/Vercel
     docs on 2026-12-17; prices change — re-verify on flip day. -->

## الخلاصة بالعربي

**دلوقتي: ولا حاجة تتفعّل.** الموقع شغال على Vercel وقاعدة البيانات
Neon، والصور محفوظة جوه قاعدة البيانات. مفيش حساب Cloudflare يتعمل
دلوقتي، ومفيش فلوس، ومفيش تغيير في أي حاجة شغالة.

**بعدين، أول ما ييجي وقتها: R2 بس.** دي مخزن صور: 10 جيجا مجانًا كل
شهر، ونقل الصور للزوار مجانًا دايمًا. ده بيخفف الضغط عن قاعدة
البيانات اللي مساحتها المجانية 1 جيجا بس وبتتشارك مع كل بيانات
المنتج. الكود جاهز من قبل ومقفول بمفتاح (`PHOTO_OBJECT_STORAGE`)
مش هيتفتح غير بقرارك وبعد ما نكمل شروطه. الشرط الوحيد اللي عليك
إنت شخصيًا: تعمل حساب Cloudflare وتحط وسيلة دفع، لأنهم بيطلبوها
حتى لو الاستخدام جوه المجاني — ولو عدّينا المجاني في يوم، الزيادة
بتتخصم منها تلقائيًا، فهنحط تنبيه فوترة قبل أي تفعيل. التوقيت
الصح: أول عميل دافع، أو أول تنبيه إن مساحة الصور بتقرب من حدها،
أو قبل دفعة تسويق كبيرة — أيهم ييجي الأول.

**بعدين مع الدومين: DNS بس، من غير وسيط.** لما نشتري دومين (ده
قرار لوحده ولسه وقته مجاش)، ممكن DNS يبقى عند Cloudflare مجانًا،
لكن السجلات اللي بتشاور على Vercel تفضل «DNS only» زي ما Vercel
نفسها بتنصح. تشغيل وسيط Cloudflare قدام Vercel (السحابة البرتقالي)
هيعمل مشاكل في الشهادات والكاش وحدود الطلبات، ومش هيضيف حماية
حقيقية فوق اللي عندنا.

**Turnstile (اختبار «إنت إنسان؟»): مش دلوقتي.** مجاني، لكن مفيش
عندنا دليل على هجوم بوتات، وعندنا حدود طلبات شغالة. لو ظهر إساءة
استخدام حقيقية في التسجيل أو الدخول، نركّبه هناك بس — عمره ما
يقف قدام ضيف بيأكد حضوره ولا قدام فريق الباب.

**لأ، مش هناخدها:** نقل الموقع نفسه لـ Cloudflare، ولا خدمة الصور
بتاعتهم (عندنا معالجة صور شغالة)، ولا أي خطة مدفوعة. كل خدمة
جديدة لازم تثبت إنها بتحل مشكلة حقيقية عندنا الأول.

---

## Decision (English, technical)

Status: **nothing adopted now, no flag flipped, no account, no DNS
change, no paid service.** This doc is the verdict plus the safe
prep that landed with it (per-variable R2 env diagnosis in the
readiness report). Pricing/domain decisions stay separate and
later, exactly as already recorded.

### Verdict table

| Cloudflare product | Verdict | Trigger / reason |
|---|---|---|
| **R2** (photo object storage) | **Adopt later** — first and only planned adoption | First paying organizer, storage-quota warning, or pre-marketing push, whichever first. Adapter already built flag-OFF (`src/lib/object-storage.ts`, `docs/object-storage-r2.md`) |
| **DNS** (authoritative, free) | Adopt later, with the custom domain | Only when a domain is bought. Records pointing at Vercel stay **DNS-only** (grey cloud) |
| **CDN / WAF proxy** in front of Vercel | **Never as default**; only with a named, measured reason | Double-CDN: Vercel advises against a reverse proxy in front of a project; proxying breaks its domain/certificate validation, and our rate-limit identity (`x-vercel-forwarded-for`, `src/lib/rate-limit.ts`) would collapse to Cloudflare egress IPs — many guests behind one bucket, the NAT-429 failure we already fought |
| **Turnstile** | Later, trigger-based | Real bot abuse evidence on register/login/general-link abuse. Never on guest RSVP or door paths (guest experience wins; no forced step) |
| **Images** (transformations/storage) | Never | `sharp` already sanitises/resizes at upload; venue photos serve immutable-cached. Free tier is 5,000 unique transformations/month, then new transforms **error (9422)** — a guest-visible failure mode to save nothing. Paid storage duplicates R2 |
| Workers / Pages / D1 / KV / Access / Tunnel / Email Routing | Never | A platform migration or a second backend for zero named problem. Vercel + Neon stay |

### R2 economics (official docs, checked 2026-12-17)

- Free tier, monthly, Standard storage: **10 GB-month, 1M Class A
  (writes), 10M Class B (reads), egress free** (deletes free).
  Source: developers.cloudflare.com/r2/pricing (updated
  2026-12-15).
- Overage: Class A $4.50/M, Class B $0.36/M. Storage is $0.015/
  GB-month today, **rising to $0.0185/GB-month on 2027-01-01**
  (existing pay-as-you-go subscriptions move 2027-03-15) — the
  pricing page already tables $0.0185. At our scale this is
  rounding: 20 GB over the free tier ≈ $0.37/month.
- **Payment method required to enable R2 at all**, even inside
  the free tier: get-started requires completing checkout to add
  an R2 subscription, and account activation requires a billing
  profile with a payment method on file. Overage bills that
  method automatically — there is no hard cap — so a billing
  alert is part of the flip, not an afterthought.
- Honest scope of the saving: photos leave Neon's shared 1 GB
  free project storage and its egress, and backups stop carrying
  base64 bytes. Guest bandwidth still rides Vercel (the photo
  route proxies bytes under immutable cache headers; the bucket
  stays private, no public r2.dev domain), so R2 does **not**
  reduce Vercel transfer. Anyone claiming otherwise is selling.

### What Shady alone must do, later, in order

Nothing on this list is for now; each step waits for the trigger
above and the remaining pre-flip blockers in
`docs/object-storage-r2.md` (quota/backup/erasure/orphan code
landed in maturity slice C; left: pilot extension beyond venue
photos, pricing re-verify, first live round-trip):

1. Create the Cloudflare account; enable R2 (payment method on
   file — his call, his card); set a billing alert.
2. Create one **private** bucket; do not enable the public
   r2.dev domain.
3. Create an API token scoped to **Object Read & Write on that
   bucket only** (never an account-wide/admin token).
4. Put `PHOTO_OBJECT_STORAGE` (still unset/off), `R2_ENDPOINT`,
   `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
   directly into Vercel env — never chat, never git.
5. Run `npm run flag-on:readiness`: expect
   `r2 env diagnosis: state=off-staged`. Anything else names the
   exact variable to fix. The flip itself is a separate,
   reviewed step after the blockers land; rollback is unsetting
   the flag (new photos return to data URLs, stored objects keep
   resolving).

Domain/DNS, when that separate decision comes: registrar choice
is open; if DNS lands on Cloudflare, Vercel records stay
DNS-only, and any future orange-cloud proxy proposal must first
re-prove certificate renewal, cache behaviour, and rate-limit
identity with real IPs — in writing, before the switch.

### Turnstile, if the trigger ever fires (design only, no code)

Free plan (official plans page): unlimited challenges, up to 20
widgets, 10 hostnames/widget, branding stays. Prep is
deliberately **not** code: a verifier leaf with no caller is dead
code and a half-on risk, so this section is the whole prep.

- Surfaces: register/login (and general-link abuse if evidenced).
  Never guest confirm/decline, never door check-in.
- Server-side Siteverify is mandatory (widget alone protects
  nothing); check `success` **and** `hostname` **and** `action`;
  tokens are single-use, 300-second validity.
- CSP must change in the same slice: `challenges.cloudflare.com`
  in script/frame/connect — today `frame-src 'none'`
  (`src/lib/shared/csp.ts`), so this is a reviewed security
  change, not a config toggle.
- Decide fail-open vs fail-closed per surface before building
  (auth fail-closed matches our rate-limit presets; anything
  guest-adjacent fails open or does not get Turnstile).
- Arabic widget language + privacy note (browser signals to a
  third party) reviewed before it faces a real organizer.

### Safe prep landed with this decision

- `diagnoseObjectStorageEnv` (`src/lib/object-storage.ts`):
  per-variable missing/malformed codes and one state
  (`off-clean` / `off-staged` / `off-partial` / `flag-ignored` /
  `on-incomplete` / `on-malformed` / `on-configured`), sharing
  validators with the adapter so diagnosis and behaviour cannot
  disagree. Values never echo. The readiness script prints it.
  The dangerous shape — flag on, config incomplete, uploads
  silently staying data URLs while the operator believes photos
  moved — now names the exact variable instead of one collapsed
  `PHOTO_STORAGE_HALF_CONFIGURED`.
- Endpoint guard tightened: port/query/fragment endpoints are
  refused, not silently rewritten to a different endpoint;
  `R2_REGION` format is validated instead of signing with any
  string. Both only affect malformed env, which already fell
  back to data URLs — no behaviour change for valid config or
  for the flag-off product.
- `.env.example` now names the R2 variables (commented, no
  values); they were absent from the inventory entirely.
- `docs/object-storage-r2.md` pricing corrected to the
  $0.0185 schedule above.

### NOT done, honestly

- No Cloudflare account, bucket, token, DNS record, or flag
  change — all later, all gated above.
- No live R2 round-trip has ever run; the adapter is proven by
  injected-fetch tests only. First real upload happens in the
  flip slice, watched.
- Turnstile/WAF/Images: no code, by the verdicts above.
- R2 pre-flip blockers (quota, backup/erasure/orphan, pilot
  scope) remain open and owned by the flip slice — this
  decision does not close them.
