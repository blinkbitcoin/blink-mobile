# TODO

Left for the end: checks that need real hardware or accounts the dependency upgrades
could not be verified with on emulators and simulators.

## Real-device tests

### iPhone: iCloud backup and restore (react-native-cloud-storage 3, 7564e309f)

Needs a real iPhone signed in to iCloud, with iCloud Drive on. Simulators can't run the
debug app on this Mac (GT3Captcha has no arm64 simulator slice), and iCloud was never
exercised in testing.

- [ ] **Update keeps the backup:** on the current release, back up a self-custodial
      wallet to iCloud. Update to this build: the backup is still listed and restores.
- [ ] **Restore when the file is not on the phone yet:** back up on this build, then on a
      second iPhone (or after deleting and reinstalling the app) restore from iCloud. The
      backup is found and opens. v2 missed backups iCloud had not downloaded yet.
- [ ] **iCloud off:** with iCloud Drive turned off for the app, a backup shows the
      sign-in-to-iCloud error.

### Android phone: stored data survives the update (async-storage 3.2.1, 43d3a9f4d)

Passed on emulators: v2 build, then 3.1.1 over it, and on Android 9, where 3.1.1 lost recent writes,
3.2.1 over it. Once more on a real phone with real data:

- [ ] On the current release, with a self-custodial wallet, a completed backup, a changed
      display currency and a dismissed backup nudge: update to this build. All of them
      are still there.

### Real wallet: Breez SDK 0.29 (needs BREEZ_API_KEY and a funded wallet)

The unit tests run against a mocked SDK; the real library, its wallet-database migrations
and the full transfer re-sync were never exercised. Follow the "Self-custodial wallet
(Breez SDK 0.29)" entry in docs/CI_MIGRATION_QA.md, on Android and on an iPhone:

- [ ] Update over a 0.22 wallet with history; balance, payments and Lightning address intact.
- [ ] Receive (Lightning, Lightning address, on-chain deposit claim) and send (Lightning,
      Lightning address, on-chain); an expired invoice is refused.
- [ ] Stable Balance conversion both ways.
- [ ] Paste the payment code formats users use (BIP-21, Lightning address, LNURL).
- [ ] Back up and restore the wallet.

### Android release: Firebase ad-library runtime check (Firebase BoM 34.18.0)

Step 4 of the re-audit in docs/android-firebase-ad-libraries.md. Steps 1–3 are done:
dependency graph and bytecode from the Gradle cache, and the release APK (no ad classes,
no AD_ID/ADSERVICES permissions) on sync/main-2026-12 at a2a08ccbe. The runtime step
needs a release build, which talks to production, a signed-in account, and the Firebase
console (project galoyapp).

- [ ] Release build on a scratch emulator with FA/FA-SVC verbose and
      `debug.firebase.analytics.app com.galoyapp`; cold start, sign in, use it a few
      minutes, background and foreground.
- [ ] logcat has no `NoClassDefFoundError` or `Task exception on worker thread`.
- [ ] Events show up in Firebase DebugView.
- [ ] Clear the debug app (`debug.firebase.analytics.app .none.`) and delete the emulator.

### Card: add to Apple/Google Wallet (MeaWallet SDK, needs MeaWallet access)

MeaWallet's push provisioning SDK comes from a private registry: `MEA_RN_USER` and
`MEA_RN_PASSWORD` in `meawallet-rn.env`, plus `mea_config` (docs/dev.md, "Card push
provisioning SDK"). Nobody on this work has them. Without them `pnpm install` leaves the
SDK out, the app builds and runs as usual, and "Add to wallet" is simply not offered
(`canAddCardToWallet` returns false when the SDK is missing). The feature is off in every
build anyway: `fetchCardProvisioningData` is null until blink-card exposes the card secret.

- [ ] Get the credentials from whoever holds the MeaWallet account (Rain shared
      `mea_config`); run `pnpm install` with them and the MeaWallet contract spec (the one
      suite always skipped without them).
- [ ] Release jobs set `MEA_REQUIRED=1`, so a release never ships without the SDK.
- [x] A dev-only stand-in for the SDK: developer screen, "Fake device wallet (add to
      wallet)" (docs/dev.md). Still to do: Maestro flows for the add-to-wallet outcomes
      (needs a logged-in account with a card, so the local backend).
- [ ] On a real device with a signed build: add the card to Apple Wallet and Google Wallet.

## Planned work

### iOS: move to dynamic frameworks, then Firebase 27

Firebase 26.4 is the end of the line on the current iOS build, not a pause. From Firebase
Apple SDK 13, Google ships iOS only through Swift Package Manager (CocoaPods stopped at
12.19.3). React Native Firebase 27 resolves Firebase through SPM and refuses static pod
linkage (`pod install` fails), and upstream plans no change. Staying on 26.4 means no
further Firebase iOS updates, security fixes included. Plan the switch as real work:

- [ ] Switch the iOS app to `use_frameworks! :linkage => :dynamic` and get every pod
      building and running that way: Breez SDK, Skia, quick-crypto/Nitro, GT3Captcha (a
      prebuilt static framework), and React-Core (the Podfile already builds it from
      source for RNFirebase).
- [ ] Resolve AppCheckCore: Firebase's Swift package brings one copy, GoogleSignIn's
      CocoaPod another (`AppCheckCore < 13, >= 11`); two copies of the same classes in
      one process. Needs GoogleSignIn on SPM, or a version that shares Firebase's.
- [ ] Then React Native Firebase 27 (Firebase iOS 13, Android BoM 35), with device checks
      of push (FCM token), App Check and Remote Config.
- [ ] Get the debug app running on iOS 27 simulators again: GT3Captcha has no arm64
      simulator slice, so the Podfile excludes arm64 and the app builds x86_64 only, which
      iOS 27 simulators cannot run. Ties in with the Geetest v4 discussion.

## Shared Workflows & Story Contract

- [ ] Scaffold an app-specific `.agents/skills/<app>-story-contract/SKILL.md` for new apps
      from `shared-workflows` (via `story-contract` CLI or `app-tooling` sync), pre-populating
      the canonical step/fixture reference from the app's registered adapter steps.
- [ ] Publish `@blinkbitcoin/story-contract` (and `@blinkbitcoin/shard-runner`) to GitHub
      Packages / npm from `shared-workflows` CI, switch consumers from `github:...#<sha>` git
      deps to versioned packages, and `.gitignore` `dist/` in `shared-workflows`.
