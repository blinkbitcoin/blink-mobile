# Dependencies held below latest

Every dependency is on its newest release except the ones below. Each is held on
purpose; the reason says what would have to change first. Releases younger than pnpm's
`minimumReleaseAge` (one day) are skipped until they are old enough.

Last reviewed: 2026-12-09.

## Runtime

| Package                                                                                       | Held at         | Latest                         | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | --------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@react-native-firebase/*` (app, analytics, app-check, crashlytics, messaging, remote-config) | 26              | 27                             | 27 resolves Firebase only through Swift Package Manager (Firebase Apple SDK 13 is not on CocoaPods) and refuses static pod linkage, so the iOS app must move to `use_frameworks! :linkage => :dynamic` first, every pod with it (Breez SDK, Skia, quick-crypto/Nitro, GT3Captcha). GoogleSignIn's CocoaPod would then bring a second copy of AppCheckCore beside Firebase's. 26 is the last major on CocoaPods (`$RNFirebaseDisableSPM` in the Podfile, Firebase iOS 12.19.3, the last CocoaPods release): no further Firebase iOS updates, security fixes included, until the move. |
| `@bitcoinerlab/secp256k1`, `@noble/hashes`, `@scure/base`                                     | 1               | 2                              | Not used directly: they satisfy `@blinkbitcoin/blink-client`, whose latest release still asks for the 1.x lines. Move with blink-client.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `react-native-screenguard`                                                                    | 2.0.0-beta5     | —                              | Has no stable 2.x release; the app is already on a beta.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `react-native-modal`                                                                          | 13.0.2          | 14.0.0-rc.1                    | 13.0.2 is the latest stable; 14 is a release candidate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `react-native-vector-icons`                                                                   | 10 (deprecated) | `@react-native-vector-icons/*` | Superseded by one package per icon family, but `@rn-vui/base` 5.1.10, the latest stable, takes it as a peer and loads 15 families from it by path (`react-native-vector-icons/MaterialIcons`, …), so every `Icon` it renders needs it. `@rn-vui/base` 6 drops the dependency, but exists only as `6.0.0-rc.0` (November 2025, no stable since). Moves with `@rn-vui` 6; the app's own three imports (Ionicons, MaterialIcons and its glyph map) and the fonts in `android/app/build.gradle` and `Info.plist` move with it.                                                           |
| `react-native-skia`                                                                           | 2.15            | 3                              | victory-native 45 (the price chart) supports Skia 2 only (`react-native-skia >=2.15.5 <3.0.0`); moves when victory-native does.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Dev

| Package                                                         | Held at               | Latest | Why                                                                                  |
| --------------------------------------------------------------- | --------------------- | ------ | ------------------------------------------------------------------------------------ |
| `@babel/core`, `@babel/runtime`                                 | 7                     | 8      | Metro needs Babel 7.                                                                 |
| `@biomejs/biome`, `oxlint`, `knip`, `lefthook`, `@commitlint/*` | shared-workflows pins | —      | Move only with the shared-workflows pin; `pnpm exec check-contract` fails otherwise. |

## Accepted audit advisories

`check:audit` (`pnpm audit --audit-level=high --prod`) fails on any high advisory in a
production dependency. Those that cannot be lifted yet are listed under
`auditConfig.ignoreGhsas` in `pnpm-workspace.yaml`, and in `osv-scanner.toml` for the
security check in CI, which reads its own list.

### GHSA-qr28-fpjm-wq7f: decode-uri-component, denial of service

- **What:** `decode-uri-component` up to 0.5.0 decodes runs of percent-encoded bytes in
  quadratic time, so a long crafted string keeps the JavaScript thread busy.
- **Path:** `js-lnurl` 0.6.0 → `query-string` 6 → `decode-uri-component` 0.2.2.
  `getParams()` (used in `app/screens/send-bitcoin-screen/payment-destination/lnurl.ts`)
  bech32-decodes the LNURL and passes the URL's query string to `query-string.parse`.
- **Reachable:** yes, with input a stranger controls. `js-lnurl` accepts LNURLs up to
  20,000 characters. A QR code holds at most about 4,300, which bounds a scanned code
  to a short stall; a pasted LNURL or a `lightning:` deep link can carry the full length
  and freeze the UI for seconds.
- **Impact:** a temporary freeze of the app on the device that opened the code. No funds,
  keys or data are exposed, and restarting the app recovers.
- **Why not lifted:** the fixed 0.5.1 is ESM-only, and `query-string` 6 loads it with
  `require()`; an override would hand it a module namespace instead of the function and
  break every LNURL. `query-string` 7 is still CommonJS but
  depends on the same vulnerable 0.2 line, and 8 and later are ESM-only.
- **Ways out:** update or replace `js-lnurl` (its last release keeps `query-string` 6);
  `pnpm patch` `query-string` to decode with `decodeURIComponent` (plus its own fallback
  for malformed input); or cap the LNURL length before `getParams()`. Then drop the
  entry from `ignoreGhsas`.

### GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr: domutils, denial of service

- **What:** `domutils` up to 4.0.2 spends excessive CPU in `removeSubsets()` and memory in
  `getFeed()` on a crafted document. Four medium advisories of the same release cover its
  search, text and position functions; `osv-scanner.toml` lists all six.
- **Path:** `react-native-svg` 15 → `css-select` 5 → `domutils` 3.1.0. The asset generator of
  `react-native-bootsplash` and `svgo` (the SVG transformer) also reach it, at build time only.
- **Reachable:** no. `css-select` uses `domutils` only when the caller passes no adapter, and
  `react-native-svg` passes its own with every query. Nothing calls `getFeed()`.
- **Impact:** none in the app.
- **Why not lifted:** the fixed 4.1.0 is ESM-only, and `css-select` 5 loads it with
  `require()`.
- **Ways out:** a `react-native-svg` that moves to `css-select` 7, which is ESM too and asks
  for `domutils` 4. Then drop the entries from both lists.

## Licenses allowed beyond the shared allowlist

`check:licenses` adds these with `--allow` (in `package.json`):

- **Zlib:** permissive.
- **LGPL-3.0-or-later:** only `@img/sharp-libvips-*`, the libvips that sharp 0.35 installs
  as a separate package. sharp is used by `react-native-bootsplash`'s asset generator
  (`pnpm splash:ios`, `pnpm splash:android`), which a developer runs on the app's own
  logo. It is not in the app bundle or the native builds, so no LGPL code ships to users.
