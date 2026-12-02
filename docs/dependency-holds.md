# Dependencies held below latest

Every dependency is on its newest release except the ones below. Each is held on
purpose; the reason says what would have to change first. Releases younger than pnpm's
`minimumReleaseAge` (one day) are skipped until they are old enough.

Last reviewed: 2026-12-02.

## Runtime

| Package                                                                                       | Held at     | Latest      | Why                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------- | ----------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@react-native-firebase/*` (app, analytics, app-check, crashlytics, messaging, remote-config) | 23          | 27          | 27 installs Firebase only through Swift Package Manager with dynamic framework linkage (blink builds static), needs Kotlin 2.4 (blink: 2.2), and conflicts with GoogleSignIn's AppCheckCore 11. 26 removes the namespaced API (about 13 source files). The native Firebase SDK majors own FCM tokens, App Check keys and the Remote Config cache, so the move needs device and backend checks. |
| `@breeztech/breez-sdk-spark-react-native`                                                     | 0.22        | 0.29        | The self-custodial wallet's money path: seven releases of forward-only wallet-database migrations (including a full transfer re-sync) and protocol changes. Needs testing against the backend with real funds.                                                                                                                                                                                 |
| `@react-native-async-storage/async-storage`                                                   | 2           | 3           | API changes in three modules, and on Android it silently migrates all stored data into a new Room database and drops the 16 MB size setting.                                                                                                                                                                                                                                                   |
| `@formatjs/intl-numberformat`                                                                 | 9           | 10          | A rewrite of the engine that formats every amount the wallet shows, with CLDR 49 data that deliberately changes output.                                                                                                                                                                                                                                                                        |
| `@formatjs/intl-relativetimeformat`                                                           | 11          | 13          | Changes visible text in Vietnamese, Xhosa and Quechua, and needs import-path changes.                                                                                                                                                                                                                                                                                                          |
| `@bitcoinerlab/secp256k1`, `@noble/hashes`, `@scure/base`                                     | 1           | 2           | Not used directly: they satisfy `@blinkbitcoin/blink-client`, whose latest release still asks for the 1.x lines. Move with blink-client.                                                                                                                                                                                                                                                       |
| `react-native-bootsplash`                                                                     | 5           | 7           | Changes how the Android splash is drawn (edge-to-edge, a View instead of a Dialog) at every cold start.                                                                                                                                                                                                                                                                                        |
| `react-native-cloud-storage`                                                                  | 2           | 3           | Changes iCloud file discovery and download for the calls the wallet's iCloud backup and restore depend on.                                                                                                                                                                                                                                                                                     |
| `react-native-country-picker-modal`                                                           | 2           | 3           | Changes the phone-login picker: Android modal insets and search results (Fuse 3 to 7).                                                                                                                                                                                                                                                                                                         |
| `react-native-haptic-feedback`                                                                | 2           | 3           | Changes the haptics users feel on sent and received payments, and Android 13+ can silence a vibration the app forces today.                                                                                                                                                                                                                                                                    |
| `react-native-image-picker`                                                                   | 7           | 8           | Android switches to the system Photo Picker (different UI and permission path), HEIC images become JPEG before QR decoding, and blink's patch needs porting.                                                                                                                                                                                                                                   |
| `react-native-nfc-manager`                                                                    | 3           | 4           | A full native rewrite of the NFC reader that feeds LNURL-withdraw; the maintainers ask for physical-device testing.                                                                                                                                                                                                                                                                            |
| `react-native-reanimated-carousel`                                                            | 4           | 5           | A full API migration (3 source files, 5 specs) with visible accessibility and gesture changes.                                                                                                                                                                                                                                                                                                 |
| `react-native-url-polyfill`                                                                   | 2           | 4           | Swaps the URL parser under the WebView origin allowlist, the account-closed deeplink gate and the LNURL-withdraw callback.                                                                                                                                                                                                                                                                     |
| `rn-qr-generator`                                                                             | 1           | 2           | Becomes a TurboModule and changes iOS gallery-QR decoding, which feeds the send flow; blink's patch needs porting.                                                                                                                                                                                                                                                                             |
| `victory-native`                                                                              | 40          | 43          | Requires moving the native Skia dependency to a different package (`react-native-skia` 2.15), plus 2.5 years of chart changes.                                                                                                                                                                                                                                                                 |
| `react-native-screenguard`                                                                    | 2.0.0-beta5 | —           | Has no stable 2.x release; the app is already on a beta.                                                                                                                                                                                                                                                                                                                                       |
| `react-native-modal`                                                                          | 13.0.2      | 14.0.0-rc.1 | 13.0.2 is the latest stable; 14 is a release candidate.                                                                                                                                                                                                                                                                                                                                        |

## Dev

| Package                                                         | Held at               | Latest | Why                                                                                  |
| --------------------------------------------------------------- | --------------------- | ------ | ------------------------------------------------------------------------------------ |
| `@babel/core`, `@babel/runtime`                                 | 7                     | 8      | Metro needs Babel 7.                                                                 |
| `@biomejs/biome`, `oxlint`, `knip`, `lefthook`, `@commitlint/*` | shared-workflows pins | —      | Move only with the shared-workflows pin; `pnpm exec check-contract` fails otherwise. |

## Accepted audit advisories

`check:audit` (`pnpm audit --audit-level=high --prod`) fails on any high advisory in a
production dependency. One cannot be lifted yet; it is listed under
`auditConfig.ignoreGhsas` in `pnpm-workspace.yaml`, which is the only place to add one.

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

### GHSA-f88m-g3jw-g9cj, GHSA-rgj7-g3m4-5g8c, GHSA-wq5f-xc86-pv6w: sharp 0.32

- **What:** vulnerabilities in the image libraries sharp 0.32 bundles (libvips, libheif,
  librsvg), triggered by crafted images.
- **Path:** `react-native-bootsplash` → `sharp`. Only bootsplash's asset generator
  (`pnpm splash`) loads it, run by a developer on the app's own logo. It is not part of
  the app bundle or the native builds.
- **Impact:** none for users; a developer would have to feed the generator a crafted image.
- **Why not lifted:** sharp 0.35 fixes them but ships libvips as a separate
  LGPL-3.0-or-later package, which the organisation's license allowlist does not accept.
  Allowing it (`check-licenses --allow LGPL-3.0-or-later`) is a licensing decision; with
  it, the override `'sharp@<0.35.5': '^0.35.5'` lifts all three (0.35 runs every
  operation the generator uses).
