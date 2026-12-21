# Review

Open problems with a proposed solution, waiting for a decision.

## Debug builds share their app ID with the Play Store app

**Problem.** Android debug builds use the production application ID, `com.galoyapp`
(`android/app/build.gradle` sets no `applicationIdSuffix` for `debug`). On a phone that
holds the Blink app from the Play Store:

- A debug build cannot be installed beside it: `adb install` fails on the signature
  mismatch, so the real app has to be uninstalled first, wallet data and all.
- Anything that acts on the package ID reaches the real app. `pm clear com.galoyapp`, the
  usual way to start a test run fresh, would wipe it, including a self-custodial wallet that
  has not been backed up.

Mitigated for now, not solved: the local E2E run clears data only through
`dev/bin/clear-dev-app.sh`, which refuses unless the installed app is debuggable (`run-as`
works for debug builds alone), and `dev/bin/connect.sh` writes through `run-as` too.

**Proposal.** Give debug builds their own ID, `com.galoyapp.debug`
(`applicationIdSuffix ".debug"` on the `debug` build type), so the two apps sit side by
side and no debug tooling can touch the real one. What it takes:

- **Firebase (owner decision):** register `com.galoyapp.debug` as an Android app in the
  Firebase project (72279297366) and add its client to `android/app/google-services.json`;
  the Google Services plugin fails the build without a matching client. It carries App Check
  (and its debug provider), Crashlytics, Analytics, Remote Config and messaging (push) for
  debug builds.
- **Google sign-in (Drive backup):** an OAuth Android client for `com.galoyapp.debug` with
  the debug keystore's SHA-1.
- **Code and tooling that name the ID:** `dev/bin/connect.sh`, `dev/bin/clear-dev-app.sh`,
  the Maestro `APP_ID` (shared-workflows reads the application ID from the build), docs, and
  anything that matches on `com.galoyapp` for debug builds. `namespace` (the Java/Kotlin
  package) stays `com.galoyapp`.
- **Deep links:** intent filters move with the ID, so a link opens whichever of the two apps
  the user picks; nothing to change unless App Links verification is wanted for debug.
- **iOS, optionally the same:** `io.galoy.bitcoinbeach.debug` for the Debug configuration,
  with its own Firebase iOS app and provisioning profile. Simulators do not need it; a real
  iPhone with the App Store app does.

Once the Firebase app exists, the change is small and can be checked on an emulator: the
debug build installs beside a release build, logs in on the local backend, and App Check,
push registration and Crashlytics report under the new app.

## The local backend pulls a dozen images from Docker Hub

**Problem.** The local backend (`dev/bin/backend.sh`, `docs/local-backend.md`) pulls its
images by digest, as `dev/docker-compose.lock.yml` pins them. Twelve of them come from
Docker Hub, which limits pulls: 100 per 6 hours per IP for anonymous pulls. On this Mac the
limit was already hit once, during a run of digest lookups. GitHub documents public images
pulled on its hosted runners (`ubuntu-latest`, which the E2E job uses) as exempt, but
there are community reports of 429s there anyway, and self-hosted runners and developers'
machines are never exempt. Today the only defence is the pull retries in `backend.sh`.

The Docker Hub images (12 packages, 13 tags):

| Image                                  | Tag(s)                    | Used by                                                                             |
| -------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------- |
| `postgres`                             | 14.1, 15.1                | the databases for kratos, hydra, bria, notifications, svix, API keys, price history |
| `mongo`                                | 7.0.6                     | core's main database                                                                |
| `redis`                                | 7.0.8                     | core's cache and rate limits                                                        |
| `oryd/kratos`                          | v1.0.0                    | login                                                                               |
| `oryd/hydra`                           | v2.2.0                    | OAuth                                                                               |
| `oryd/oathkeeper`                      | v0.40.6-distroless        | the gateway the app talks to                                                        |
| `lightninglabs/lnd`                    | v0.21.7-beta              | both Lightning nodes                                                                |
| `lnliz/bitcoind`                       | v31.1                     | regtest bitcoind, the signer, the miner                                             |
| `cculianu/fulcrum`                     | latest (pinned by digest) | the Electrum server                                                                 |
| `svix/svix-server`                     | v1.38                     | webhooks                                                                            |
| `otel/opentelemetry-collector-contrib` | 0.84.0                    | tracing                                                                             |
| `busybox`                              | (pinned by digest)        | quickstart's test container                                                         |

Core's own images (`us.gcr.io/galoy-org/...`) and `ghcr.io/apollographql/router` are on
registries without that limit and stay as they are.

**Proposal.** Mirror those images, by digest, to GitHub's registry, and have the lock name
the mirror:

- Copy each pinned digest to `ghcr.io/blinkbitcoin/mirror/<original path>` (for example
  `ghcr.io/blinkbitcoin/mirror/postgres`, `ghcr.io/blinkbitcoin/mirror/oryd/kratos`) with
  `crane copy`, which keeps manifests byte-identical, so the digests, and what runs, do not
  change.
- Public packages: CI and developers pull them without signing in, from GitHub's own
  network on CI.
- A shared `mirror/` namespace rather than one named after this app, so core, other apps or
  core's CI can use the same copies.
- `make backend-lock` (and so `make backend-update`) mirrors any digest the lock adds and
  writes the mirror's name into the lock; a small workflow can do the same whenever the
  lock changes.

**Needs (owner decision):** publishing packages under the `blinkbitcoin` organisation, and
a token with `write:packages` for the first copy and for whoever (or whichever workflow)
re-locks.

**Alternatives considered:**

- A Docker Hub login as a CI secret: simple, but ties CI to one account's limits, needs a
  secret, and does nothing for developers' machines.
- Caching the images in the Actions cache: several GB per restore, close to the repository's
  cache limit, and shared-workflows' E2E job has no hook for a cache step.

## Breez SDK pulls its uniffi helper from a git fork

**Problem.** Breez SDK 0.29 (`@breeztech/breez-sdk-spark-react-native`) depends on
`uniffi-bindgen-react-native` through a git commit of Breez's own fork
(`github.com/breez/uniffi-bindgen-react-native#309bc8f`): upstream 0.29.3-1 plus one
6-line change to `cpp/includes/RustBuffer.h` (`uint64_t` instead of `size_t`, which
fixes a crash on 32-bit ARM). pnpm 12 refuses a git subdependency
(`ERR_PNPM_EXOTIC_SUBDEP`) because it bypasses the registry's integrity checks and the
one-day release age.

Worked around for now, not solved:

- `pnpm-workspace.yaml` overrides the helper, for Breez only, with the registry 0.29.3-1,
  and `patches/uniffi-bindgen-react-native@0.29.3-1.patch` adds the same fix (the patched
  struct matches the fork's).
- The override wins silently over whatever a later Breez asks for, so
  `__tests__/patches/uniffi-bindgen-react-native-pin.spec.ts` fails CI as soon as Breez
  asks for another commit or version, or its iOS pod disagrees with the override.

Every Breez upgrade therefore means checking the helper by hand, and we carry a patch for
a fix that upstream released long ago.

**Proposal.** Ask Breez to depend on an npm release of `uniffi-bindgen-react-native`
instead of their fork. Upstream merged the same fix in February 2026
(jhugman/uniffi-bindgen-react-native#344) and released it in 0.30.0-1, so the fork is no
longer needed. Once Breez depends on that release (or a later one), blink drops the
override, the patch and the pin guard, and pnpm installs Breez as it is.

**Needs (owner decision):** opening the issue or PR on `breez/spark-sdk` (outward-facing,
so it should come from the team). A draft:

> **Depend on uniffi-bindgen-react-native from npm instead of the git fork**
>
> `@breeztech/breez-sdk-spark-react-native` 0.29.0 declares
> `"uniffi-bindgen-react-native": "git+https://github.com/breez/uniffi-bindgen-react-native.git#309bc8fa…"`.
> Package managers that block git subdependencies by default (pnpm 12:
> `ERR_PNPM_EXOTIC_SUBDEP`) refuse to install the SDK, and apps end up overriding the
> helper and patching it themselves.
>
> The fork's only change (RustBuffer `uint64_t` fields, for 32-bit ARM) was merged
> upstream in jhugman/uniffi-bindgen-react-native#344 and released in 0.30.0-1. Could the
> SDK depend on that npm release (or later), with the podspec's
> `s.dependency "uniffi-bindgen-react-native"` raised to match?
