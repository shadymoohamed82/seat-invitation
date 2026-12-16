# Vendored dependencies

## xlsx-0.20.3.tgz — SheetJS Community Edition

- **Why vendored:** the npm registry copy of `xlsx` is frozen at
  0.18.5, which carries CVE-2023-30533 (prototype pollution when
  reading a crafted file, fixed in 0.19.3) and CVE-2024-22363
  (ReDoS, fixed in 0.20.2). SheetJS publishes fixed releases only
  from its own CDN. Vendoring the tarball keeps CI and deploys
  independent of that CDN's availability; `package-lock.json`
  pins the tarball integrity hash.
- **Source:** https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
  (downloaded 2026-12-16).
- **SHA-256:** `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8`
- **Licence:** Apache-2.0 (see `LICENSE` inside the tarball).
  Free; no paid SheetJS Pro features are used.
- **Used by:** `src/lib/shared/parse-guest-list.ts` only
  (host-side guest-list import, in the browser; never on the
  server), behind the size/format/expansion bounds there.
- **Updating:** download the new tarball from the SheetJS CDN,
  verify it is the version you expect (`package/package.json`
  inside), replace this file, run
  `npm install --save-exact xlsx@file:vendor/xlsx-<version>.tgz`,
  update the version + SHA-256 above, and re-run
  `tests/hard2-c-sqlite-xlsx.test.ts` plus the parse-guest-list
  suites. Never `npm install xlsx` from the registry — that
  silently returns to the vulnerable 0.18.5.
