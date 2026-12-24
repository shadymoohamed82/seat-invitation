// Occasion OG preview PNGs, base64-encoded (Design44) — index.
//
// One module per occasion (og-wedding-b64.ts, og-engagement-b64.ts,
// og-birthday-b64.ts, og-graduation-b64.ts) so no generated data
// file crosses the 600-line ratchet. Binary cannot travel through
// the snapshot-push route (UTF-8 text only); scripts/write-og-seal.ts
// (prebuild/predev/pretest) decodes these into public/og-*.png.
// Artwork source: src/lib/shared/og-card.ts (shapes only, no text,
// so no guest or event name can ride the image).
import { OG_WEDDING_PNG_BASE64 } from "./og-wedding-b64";
import { OG_ENGAGEMENT_PNG_BASE64 } from "./og-engagement-b64";
import { OG_BIRTHDAY_PNG_BASE64 } from "./og-birthday-b64";
import { OG_GRADUATION_PNG_BASE64 } from "./og-graduation-b64";

export {
  OG_WEDDING_PNG_BASE64,
  OG_ENGAGEMENT_PNG_BASE64,
  OG_BIRTHDAY_PNG_BASE64,
  OG_GRADUATION_PNG_BASE64,
};

export const OG_OCCASION_PNG_BASE64: Record<string, string> = {
  "og-wedding.png": OG_WEDDING_PNG_BASE64,
  "og-engagement.png": OG_ENGAGEMENT_PNG_BASE64,
  "og-birthday.png": OG_BIRTHDAY_PNG_BASE64,
  "og-graduation.png": OG_GRADUATION_PNG_BASE64,
};
