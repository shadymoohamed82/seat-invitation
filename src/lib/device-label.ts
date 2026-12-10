/**
 * Signed-in device labels — display-time parsing (premium round, R13a).
 *
 * Sessions store the raw browser user-agent string as `deviceLabel`
 * (login/register fall back to `req.headers.get("user-agent")`), so
 * the panel used to show the raw string:
 * "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 …". A premium
 * product shows "Chrome on Linux" instead — the "Last seen …" line
 * already exists, so the label is the only thing that needed fixing.
 *
 * Parsing happens HERE, at display time, not at login: every stored
 * session — including ones created before this fix — renders
 * friendly, and no API route has to change. Dependency-free: the
 * parser is a short ordered match over the UA string, with the
 * unparseable case falling back to the raw string truncated to 80
 * characters (the old behaviour, never worse).
 *
 * Detection order matters: Edge and Opera both contain "Chrome",
 * Chrome on iOS reports "CriOS", and headless Chrome reports
 * "HeadlessChrome" — all still Chrome to the host.
 */
export function formatDeviceLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  const ua = raw.trim();
  if (!ua) return "";

  const browser = detectBrowser(ua);
  const os = detectOs(ua);
  if (browser && os) return `${browser} on ${os}`;
  if (browser) return browser;
  if (os) return os;
  // Unparseable (a custom label such as "door", or an unknown UA):
  // show it as stored, truncated — never invent a browser.
  return ua.length > 80 ? `${ua.slice(0, 80)}…` : ua;
}

function detectBrowser(ua: string): string | null {
  if (/Edg(e|A|iOS)?\//i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/SamsungBrowser\//i.test(ua)) return "Samsung Internet";
  if (/CriOS\/|FxiOS\/|EdgiOS\//i.test(ua)) {
    if (/CriOS\//i.test(ua)) return "Chrome";
    if (/FxiOS\//i.test(ua)) return "Firefox";
    return "Edge";
  }
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/(Headless)?Chrome\//i.test(ua)) return "Chrome";
  // Safari last: every Chromium UA contains "Safari/", so Safari is
  // only Safari when no Chromium token matched above.
  if (/Version\/\S+.*Safari\//i.test(ua)) return "Safari";
  return null;
}

function detectOs(ua: string): string | null {
  if (/Windows NT/i.test(ua)) return "Windows";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Mac OS X/i.test(ua)) return "macOS";
  if (/Linux/i.test(ua)) return "Linux";
  return null;
}
