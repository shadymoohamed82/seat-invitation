// Invite35 invitation fonts — index of the base64 WOFF2 modules.
//
// One module per font file (each under the 600-line file cap),
// deduplicated flat: the wedding and occasion lanes shipped five
// byte-identical files between them (Archivo 900, Manrope
// 500/700/800, IBM Plex Sans Arabic 700); each now lives once.
// `scripts/write-invite-fonts.ts` materialises every entry into
// public/fonts/ (gitignored, generated) — see that script and
// public/fonts/LICENSES.md. To change a font: replace the WOFF2,
// re-encode it into its module, and update the byte count +
// SHA-256 in the module header.
import { ALEX_BRUSH_LATIN_400_BASE64 } from "./alex-brush-latin-400-b64";
import { ARCHIVO_LATIN_700_BASE64 } from "./archivo-latin-700-b64";
import { ARCHIVO_LATIN_800_BASE64 } from "./archivo-latin-800-b64";
import { ARCHIVO_LATIN_900_BASE64 } from "./archivo-latin-900-b64";
import { AREF_RUQAA_ARABIC_700_BASE64 } from "./aref-ruqaa-arabic-700-b64";
import { CHANGA_ARABIC_800_BASE64 } from "./changa-arabic-800-b64";
import { CINZEL_LATIN_700_BASE64 } from "./cinzel-latin-700-b64";
import { FRAUNCES_LATIN_600_BASE64 } from "./fraunces-latin-600-b64";
import { IBM_PLEX_SANS_ARABIC_ARABIC_400_BASE64 } from "./ibm-plex-sans-arabic-arabic-400-b64";
import { IBM_PLEX_SANS_ARABIC_ARABIC_500_BASE64 } from "./ibm-plex-sans-arabic-arabic-500-b64";
import { IBM_PLEX_SANS_ARABIC_ARABIC_600_BASE64 } from "./ibm-plex-sans-arabic-arabic-600-b64";
import { IBM_PLEX_SANS_ARABIC_ARABIC_700_BASE64 } from "./ibm-plex-sans-arabic-arabic-700-b64";
import { MANROPE_LATIN_500_BASE64 } from "./manrope-latin-500-b64";
import { MANROPE_LATIN_700_BASE64 } from "./manrope-latin-700-b64";
import { MANROPE_LATIN_800_BASE64 } from "./manrope-latin-800-b64";
import { MARHEY_ARABIC_700_BASE64 } from "./marhey-arabic-700-b64";
import { NOTO_KUFI_ARABIC_ARABIC_800_BASE64 } from "./noto-kufi-arabic-arabic-800-b64";
import { NOTO_NASKH_ARABIC_ARABIC_700_BASE64 } from "./noto-naskh-arabic-arabic-700-b64";
import { PLAYFAIR_DISPLAY_LATIN_800_BASE64 } from "./playfair-display-latin-800-b64";

/** Filename (under public/fonts/) → base64 WOFF2 bytes. */
export const INVITE_FONT_BASE64: Record<string, string> = {
  "alex-brush-latin-400.woff2": ALEX_BRUSH_LATIN_400_BASE64,
  "archivo-latin-700.woff2": ARCHIVO_LATIN_700_BASE64,
  "archivo-latin-800.woff2": ARCHIVO_LATIN_800_BASE64,
  "archivo-latin-900.woff2": ARCHIVO_LATIN_900_BASE64,
  "aref-ruqaa-arabic-700.woff2": AREF_RUQAA_ARABIC_700_BASE64,
  "changa-arabic-800.woff2": CHANGA_ARABIC_800_BASE64,
  "cinzel-latin-700.woff2": CINZEL_LATIN_700_BASE64,
  "fraunces-latin-600.woff2": FRAUNCES_LATIN_600_BASE64,
  "ibm-plex-sans-arabic-arabic-400.woff2": IBM_PLEX_SANS_ARABIC_ARABIC_400_BASE64,
  "ibm-plex-sans-arabic-arabic-500.woff2": IBM_PLEX_SANS_ARABIC_ARABIC_500_BASE64,
  "ibm-plex-sans-arabic-arabic-600.woff2": IBM_PLEX_SANS_ARABIC_ARABIC_600_BASE64,
  "ibm-plex-sans-arabic-arabic-700.woff2": IBM_PLEX_SANS_ARABIC_ARABIC_700_BASE64,
  "manrope-latin-500.woff2": MANROPE_LATIN_500_BASE64,
  "manrope-latin-700.woff2": MANROPE_LATIN_700_BASE64,
  "manrope-latin-800.woff2": MANROPE_LATIN_800_BASE64,
  "marhey-arabic-700.woff2": MARHEY_ARABIC_700_BASE64,
  "noto-kufi-arabic-arabic-800.woff2": NOTO_KUFI_ARABIC_ARABIC_800_BASE64,
  "noto-naskh-arabic-arabic-700.woff2": NOTO_NASKH_ARABIC_ARABIC_700_BASE64,
  "playfair-display-latin-800.woff2": PLAYFAIR_DISPLAY_LATIN_800_BASE64,
};
