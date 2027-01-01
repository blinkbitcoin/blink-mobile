# Releasing Blink Mobile

Store builds and releases run through [blinkbitcoin/shared-workflows](https://github.com/blinkbitcoin/shared-workflows) and the shared Fastlane lanes from `@blinkbitcoin/app-tooling` (`fastlane/Fastfile`).

## Workflows

| Workflow                              | Trigger                                                         | What it does                                                                                                                                                                                                                                                                |
| ------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/cd-internal.yml`   | Push to `main` (non-docs) or manual `workflow_dispatch`         | Waits for `ci.yml` to go green, reserves `vX.Y.Z-build.N`, builds iOS (`.ipa`) and Android (`.aab` + universal `.apk`), runs `fastlane ios verify` and `fastlane android verify`, uploads to TestFlight Internal & Google Play Internal, and publishes a GitHub pre-release |
| `.github/workflows/cd-release.yml`    | Push to `main` or manual `workflow_dispatch`                    | Maintains the open `release-please` PR (`chore(main): release X.Y.Z`), drafts store notes, tags `vX.Y.Z` on merge, and dispatches `cd-beta.yml`                                                                                                                             |
| `.github/workflows/cd-beta.yml`       | Dispatched by `cd-release.yml` (retried by `cd-beta-retry.yml`) | Promotes the already-verified internal binary to TestFlight external beta & Google Play beta                                                                                                                                                                                |
| `.github/workflows/cd-production.yml` | Manual `workflow_dispatch`                                      | Submits/rolls out/halts/resumes/completes production releases on App Store & Google Play (gated by the `production` GitHub Environment)                                                                                                                                     |

## One-time GitHub Setup (for Internal Testing on Google Play & Apple TestFlight)

### 0. One-time `v` Anchor Tag (Required Before First Release)

Historical `blink-mobile` tags (`3.0.69`) have no `v` prefix, while `shared-workflows`'s `resolve-version.sh` reads the newest `vX.Y.Z` tag (falling back to `0.0.1` if none exists and no `release-please` PR is open yet). Push a single anchor tag pointing at the latest published release so internal builds resolve as `>= 3.0.70`:

```bash
git tag v3.0.69 3.0.69 && git push origin v3.0.69
```

### 1. GitHub Environments

Create these environments under **Settings → Environments**:

- `internal` (used by `cd-internal.yml`)
- `beta` (used by `cd-beta.yml`)
- `production` (used by `cd-production.yml` — add required reviewer(s))

### 2. Repository Variables (**Settings → Secrets and variables → Actions → Variables**)

- `STORE_UPLOADS_ENABLED` = `true` (leave unset or `false` to rehearse builds + `verify` without touching stores)
- `IOS_SIGNING_ENABLED` = `true`
- `ANDROID_SIGNING_ENABLED` = `true`
- `ANDROID_UPLOAD_CERT_SHA256` = SHA-256 fingerprint of the Android upload keystore (`keytool -list -v -keystore upload.keystore`) so `verify-android.sh` verifies the signing cert
- Optional overrides (already defaulted in workflows): `IOS_BUNDLE_ID` (`io.galoy.bitcoinbeach`), `IOS_SCHEME` (`BlinkApp`), `ANDROID_PACKAGE` (`com.galoyapp`), `BUILD_NUMBER_OFFSET` (`50000000`, see below), `TESTFLIGHT_INTERNAL_GROUP`, `TESTFLIGHT_EXTERNAL_GROUP`, `PLAY_RELEASE_STATUS` (leave empty for `completed`, or set `draft` if an app has never been published)

The build number is `BUILD_NUMBER_OFFSET` plus the commit count, and both stores share it. The Android app already published has version code `50000909`, and Android does not install a lower one over it, so the offset must never go below `50000000`. iOS jumps from 895 to the same range on its first release here, and cannot go back down afterwards.

### 3. Repository / Environment Secrets (**Settings → Secrets and variables → Actions → Secrets**)

**iOS (Apple App Store / TestFlight):**

- `MATCH_GIT_URL` — private Match certificates repo URL
- `MATCH_PASSWORD` — Match encryption passphrase
- `MATCH_GIT_BASIC_AUTHORIZATION` — base64 `username:token` for cloning `MATCH_GIT_URL`
- `ASC_KEY_ID` — App Store Connect API Key ID
- `ASC_ISSUER_ID` — App Store Connect Issuer ID
- `ASC_KEY_P8_BASE64` — base64-encoded `.p8` App Store Connect private key

**Android (Google Play):**

- `ANDROID_UPLOAD_KEYSTORE_BASE64` — base64-encoded Android upload keystore (`.keystore` / `.jks`)
- `ANDROID_UPLOAD_KEYSTORE_PASSWORD` — keystore password
- `ANDROID_UPLOAD_KEY_ALIAS` — key alias
- `ANDROID_UPLOAD_KEY_PASSWORD` — key password
- `PLAY_SERVICE_ACCOUNT_JSON` — Google Play Console service account JSON

**Build-time app env (`react-native-config`):**

- `APP_ENV_FILE` — full contents of the release `.env` file (e.g. `BREEZ_API_KEY=...`), written to `.env` before both iOS and Android builds and deleted immediately afterward

**App Review metadata (needed for Beta/Production):**

- `APP_REVIEW_EMAIL`, `APP_REVIEW_FIRST_NAME`, `APP_REVIEW_LAST_NAME`, `APP_REVIEW_PHONE`, `APP_REVIEW_DEMO_USER`, `APP_REVIEW_DEMO_PASSWORD`, `APP_REVIEW_NOTES`
